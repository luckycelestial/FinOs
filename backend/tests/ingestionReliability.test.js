/**
 * End-to-End Tests for Ingestion, Reliability, Reconciler, Fault Injection & Postgres Idempotency
 *
 * Guarantees:
 * 1. Verifies raw-body HMAC-SHA256 verification, timing-safe comparison, 5-min replay cutoff, and duplicate 200 responses.
 * 2. Verifies simulator flags (--duplicate, --out-of-order, --bad-signature, --replay-old, --kill-after N SIGKILL).
 * 3. Verifies reconciler writes idempotent reconciliation_tasks for missing/mismatched items without altering the ledger.
 * 4. Verifies live PostgreSQL-backed idempotency, RLS enforcement, and scripts/verify-recovery.js PASS/FAIL checks.
 */

import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import http from 'node:http';
import { fileURLToPath } from 'node:url';
import { createApp } from '../src/app.js';
import { env } from '../src/config/env.js';
import { computeWebhookSignature } from '../src/ingestion/ingestRouter.js';
import { reconcileSettlement } from '../src/reliability/reconciler.js';
import { PostgresFinosRepository } from '../src/repositories/postgresRepository.js';
import { runWithRlsContext } from '../src/security/rlsContext.js';
import { runSimulator } from '../../scripts/simulate-gateway.js';
import {
  computeExpectedFromScenario,
  evaluateRecoveryAssertions,
  verifyRecoveryInMemory,
  verifyRecoveryFromPostgres
} from '../../scripts/verify-recovery.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const REPO_ROOT = path.resolve(__dirname, '../..');
const DEMO_SCENARIO = JSON.parse(fs.readFileSync(path.join(REPO_ROOT, 'scenarios/demo.json'), 'utf8'));
const SETTLEMENT_DATA = JSON.parse(fs.readFileSync(path.join(REPO_ROOT, 'scenarios/settlement.json'), 'utf8'));

async function cleanupPostgresScenarioRows(pgPool) {
  const eventIds = DEMO_SCENARIO.events.map((e) => e.eventId);
  const ledgerIds = eventIds.map((id) => `ingest_${DEMO_SCENARIO.source}_${id}`);
  const txnRefs = [
    ...new Set([
      ...DEMO_SCENARIO.events.map((e) => e.txnRef),
      ...SETTLEMENT_DATA.items.map((i) => i.txnRef)
    ])
  ];
  await pgPool.query('DELETE FROM webhook_inbox WHERE event_id = ANY($1::text[])', [eventIds]);
  await pgPool.query('DELETE FROM payment_states WHERE txn_ref = ANY($1::text[])', [txnRefs]);
  await pgPool.query('DELETE FROM reconciliation_tasks WHERE txn_ref = ANY($1::text[])', [txnRefs]);
  await pgPool.query('DELETE FROM finos_events WHERE event_id = ANY($1::text[])', [ledgerIds]);
  await pgPool.query(
    "DELETE FROM finos_security_audit_logs WHERE event_type LIKE 'webhook_%' AND resource_id = ANY($1::text[])",
    [eventIds]
  );
}

async function startTestServer(app) {
  const server = http.createServer(app);
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  const { port } = server.address();
  return { server, baseUrl: `http://127.0.0.1:${port}` };
}

test('POST /v1/ingest/webhook enforces ENABLE_INGESTION flag, raw-body HMAC-SHA256, 5-min window, and duplicate 200s', async (t) => {
  const prevFlag = process.env.ENABLE_INGESTION;
  const prevSecret = process.env.WEBHOOK_SHARED_SECRET;
  t.after(() => {
    if (prevFlag === undefined) delete process.env.ENABLE_INGESTION;
    else process.env.ENABLE_INGESTION = prevFlag;
    if (prevSecret === undefined) delete process.env.WEBHOOK_SHARED_SECRET;
    else process.env.WEBHOOK_SHARED_SECRET = prevSecret;
  });

  const secret = 'unit-test-webhook-secret';
  process.env.WEBHOOK_SHARED_SECRET = secret;
  delete process.env.ENABLE_INGESTION;

  const { app, authService } = createApp();
  const { server, baseUrl } = await startTestServer(app);

  try {
    // 1. Flag off -> 404
    const offRes = await fetch(`${baseUrl}/v1/ingest/webhook`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ eventId: 'e1', state: 'PENDING' })
    });
    assert.equal(offRes.status, 404);

    // Enable ingestion
    process.env.ENABLE_INGESTION = 'true';

    // Raw body with custom whitespace preserves byte-level signature verification
    const rawBody = '{\n  "source": "gw",\n  "eventId": "raw_evt_1",\n  "txnRef": "raw_tx_1",\n  "profileId": "student_hostel",\n  "state": "PENDING",\n  "type": "debit",\n  "amountPaise": 5000\n}';
    const ts = String(Date.now());
    const sig = computeWebhookSignature({ timestamp: ts, rawBody, secret });

    // 2. Bad signature -> 401
    const badRes = await fetch(`${baseUrl}/v1/ingest/webhook`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'X-Webhook-Timestamp': ts,
        'X-Webhook-Signature': 'deadbeef'.repeat(8)
      },
      body: rawBody
    });
    assert.equal(badRes.status, 401);

    // 3. Timestamp older than 5 minutes -> 401
    const oldTs = String(Date.now() - 6 * 60 * 1000);
    const oldSig = computeWebhookSignature({ timestamp: oldTs, rawBody, secret });
    const oldRes = await fetch(`${baseUrl}/v1/ingest/webhook`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'X-Webhook-Timestamp': oldTs,
        'X-Webhook-Signature': oldSig
      },
      body: rawBody
    });
    assert.equal(oldRes.status, 401);

    // 4. Valid signed raw body -> 200 applied
    const okRes = await fetch(`${baseUrl}/v1/ingest/webhook`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'X-Webhook-Timestamp': ts,
        'X-Webhook-Signature': sig
      },
      body: rawBody
    });
    assert.equal(okRes.status, 200);
    const okJson = await okRes.json();
    assert.equal(okJson.status, 'applied');
    assert.equal(okJson.state, 'PENDING');

    // 5. Duplicate delivery -> 200 duplicate + audit log entry
    const dupRes = await fetch(`${baseUrl}/v1/ingest/webhook`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'X-Webhook-Timestamp': ts,
        'X-Webhook-Signature': `sha256=${sig}`
      },
      body: rawBody
    });
    assert.equal(dupRes.status, 200);
    const dupJson = await dupRes.json();
    assert.equal(dupJson.status, 'duplicate');

    const dupAudits = authService.memAuditLogs.filter((l) => l.eventType === 'webhook_duplicate_skipped');
    assert.ok(dupAudits.length >= 1);
  } finally {
    await new Promise((resolve) => server.close(resolve));
  }
});

test('Simulator (--duplicate --out-of-order --bad-signature --replay-old), Reconciler, and Verify-Recovery PASS/FAIL', async (t) => {
  const prevFlag = process.env.ENABLE_INGESTION;
  const prevSecret = process.env.WEBHOOK_SHARED_SECRET;
  t.after(() => {
    if (prevFlag === undefined) delete process.env.ENABLE_INGESTION;
    else process.env.ENABLE_INGESTION = prevFlag;
    if (prevSecret === undefined) delete process.env.WEBHOOK_SHARED_SECRET;
    else process.env.WEBHOOK_SHARED_SECRET = prevSecret;
  });

  process.env.ENABLE_INGESTION = 'true';
  process.env.WEBHOOK_SHARED_SECRET = 'sim-test-secret';

  const { app, profileRepo, authService } = createApp();
  const { server, baseUrl } = await startTestServer(app);

  try {
    const simResult = await runSimulator({
      scenario: path.join(REPO_ROOT, 'scenarios/demo.json'),
      url: `${baseUrl}/v1/ingest/webhook`,
      secret: 'sim-test-secret',
      duplicate: true,
      outOfOrder: true,
      badSignature: true,
      replayOld: true,
      killAfter: 0,
      spawnServer: false
    });

    assert.equal(simResult.rejectedBadSignature, 1);
    assert.equal(simResult.rejectedReplayOld, 1);
    assert.ok(simResult.duplicates >= 1);
    assert.ok(simResult.ignoredStale >= 1);

    // Checker script logic verifies count, scenario-derived balance sum, uniqueness, and duplicate audits
    const report = verifyRecoveryInMemory({
      scenarioData: DEMO_SCENARIO,
      profileRepo,
      authService,
      requireDuplicateAudit: true
    });
    assert.equal(report.passed, true, `Expected PASS, got failures: ${report.failures.join('; ')}`);
    assert.equal(report.metrics.actualNetDeltaPaise, 40_000); // +85_000 (student_hostel) - 45_000 (professional)

    // Negative assertion check: scenario-computed mismatch triggers FAIL
    const expected = computeExpectedFromScenario(DEMO_SCENARIO);
    const badCheck = evaluateRecoveryAssertions({
      expected,
      inboxRows: [],
      paymentStateRows: [],
      ledgerEventRows: [],
      auditDuplicateRows: [],
      requireDuplicateAudit: true
    });
    assert.equal(badCheck.passed, false);

    // Snapshot ledger count before reconciler runs
    const ledgerCountBefore =
      (profileRepo.eventsByProfile.student_hostel || []).length +
      (profileRepo.eventsByProfile.professional || []).length;

    const reconResult = await reconcileSettlement({
      profileRepo,
      authService,
      settlementItems: SETTLEMENT_DATA.items
    });

    assert.equal(reconResult.matchedCount, 2); // tx_demo_001 & tx_demo_002 match
    assert.equal(reconResult.tasksCreatedOrUpdated, 2); // tx_demo_005 amount_mismatch + tx_settle_orphan_001 missing_in_ledger

    const mismatchTypes = new Set(reconResult.tasks.map((task) => `${task.txnRef}:${task.mismatchType}`));
    assert.equal(mismatchTypes.has('tx_demo_005:amount_mismatch'), true);
    assert.equal(mismatchTypes.has('tx_settle_orphan_001:missing_in_ledger'), true);

    // Ledger was NEVER modified by reconciler
    const ledgerCountAfter =
      (profileRepo.eventsByProfile.student_hostel || []).length +
      (profileRepo.eventsByProfile.professional || []).length;
    assert.equal(ledgerCountAfter, ledgerCountBefore);

    // Re-running reconciler is idempotent
    await reconcileSettlement({ profileRepo, authService, settlementItems: SETTLEMENT_DATA.items });
    const storedTasks = await profileRepo.listReconciliationTasks();
    assert.equal(storedTasks.length, 2);
  } finally {
    await new Promise((resolve) => server.close(resolve));
  }
});

test('Fault-injection --kill-after N crashes server via SIGKILL semantics and recovers cleanly on replay', async (t) => {
  const prevFlag = process.env.ENABLE_INGESTION;
  const prevSecret = process.env.WEBHOOK_SHARED_SECRET;
  const prevPort = process.env.SIMULATOR_PORT;
  t.after(() => {
    if (prevFlag === undefined) delete process.env.ENABLE_INGESTION;
    else process.env.ENABLE_INGESTION = prevFlag;
    if (prevSecret === undefined) delete process.env.WEBHOOK_SHARED_SECRET;
    else process.env.WEBHOOK_SHARED_SECRET = prevSecret;
    if (prevPort === undefined) delete process.env.SIMULATOR_PORT;
    else process.env.SIMULATOR_PORT = prevPort;
  });

  process.env.ENABLE_INGESTION = 'true';
  process.env.WEBHOOK_SHARED_SECRET = 'crash-recovery-secret';
  process.env.SIMULATOR_PORT = '4291';

  let pgRepo = null;
  if (env.DATABASE_URL) {
    pgRepo = new PostgresFinosRepository(env.DATABASE_URL);
    await pgRepo.initAndSeedIfEmpty();
    await cleanupPostgresScenarioRows(pgRepo.pool);
  }

  try {
    const result = await runSimulator({
      scenario: path.join(REPO_ROOT, 'scenarios/demo.json'),
      url: 'http://127.0.0.1:4291/v1/ingest/webhook',
      secret: 'crash-recovery-secret',
      duplicate: true,
      outOfOrder: false,
      badSignature: false,
      replayOld: false,
      killAfter: 3,
      spawnServer: true
    });

    assert.equal(result.crashObserved, true);
    assert.equal(result.crashSignal, 'SIGKILL');
    // Replayed event #3 after restart must be recognized as duplicate (not double applied!)
    assert.ok(result.duplicates >= 1);
    assert.ok(result.applied >= 10);
  } finally {
    if (pgRepo) {
      await cleanupPostgresScenarioRows(pgRepo.pool);
      await pgRepo.pool.end();
      await pgRepo.appPool.end();
    }
  }
});

test('Postgres-backed idempotency, RLS enforcement, reconciler, and verify-recovery PASS', async (t) => {
  if (!env.DATABASE_URL) return;

  const prevFlag = process.env.ENABLE_INGESTION;
  const prevSecret = process.env.WEBHOOK_SHARED_SECRET;
  t.after(() => {
    if (prevFlag === undefined) delete process.env.ENABLE_INGESTION;
    else process.env.ENABLE_INGESTION = prevFlag;
    if (prevSecret === undefined) delete process.env.WEBHOOK_SHARED_SECRET;
    else process.env.WEBHOOK_SHARED_SECRET = prevSecret;
  });

  process.env.ENABLE_INGESTION = 'true';
  process.env.WEBHOOK_SHARED_SECRET = 'pg-ingestion-secret';

  const pgRepo = new PostgresFinosRepository(env.DATABASE_URL);
  await pgRepo.initAndSeedIfEmpty();
  await cleanupPostgresScenarioRows(pgRepo.pool);

  const { app, authService } = createApp({ profileRepo: pgRepo });
  const { server, baseUrl } = await startTestServer(app);

  try {
    // 1. Verify RLS blocks cross-profile ingestEvent under non-admin context
    await assert.rejects(
      () =>
        runWithRlsContext(
          { userId: 'u_student_only', authorizedProfileIds: ['student_hostel'], rlsMode: '' },
          () =>
            pgRepo.ingestEvent({
              source: 'rls_check',
              eventId: 'evt_rls_blocked',
              txnRef: 'tx_rls_blocked',
              profileId: 'professional',
              targetState: 'PENDING'
            })
        ),
      /row-level security policy/i
    );

    // 2. Run simulator with duplicates and out-of-order events against PG-backed HTTP server
    const simResult = await runSimulator({
      scenario: path.join(REPO_ROOT, 'scenarios/demo.json'),
      url: `${baseUrl}/v1/ingest/webhook`,
      secret: 'pg-ingestion-secret',
      duplicate: true,
      outOfOrder: true,
      badSignature: true,
      replayOld: true,
      killAfter: 0,
      spawnServer: false
    });

    assert.equal(simResult.rejectedBadSignature, 1);
    assert.equal(simResult.rejectedReplayOld, 1);
    assert.ok(simResult.duplicates >= 1);

    // 3. Reconcile against PG ledger + verify ledger untouched
    const eventsBeforeRecon = (
      await pgRepo.pool.query("SELECT COUNT(*)::int AS cnt FROM finos_events WHERE event_id LIKE 'ingest_razorpay_upi_%'")
    ).rows[0].cnt;

    const reconRes = await runWithRlsContext({ userId: 'system', authorizedProfileIds: [], rlsMode: 'system_admin' }, () =>
      reconcileSettlement({
        profileRepo: pgRepo,
        authService,
        settlementItems: SETTLEMENT_DATA.items
      })
    );
    assert.equal(reconRes.matchedCount, 2);
    assert.equal(reconRes.tasksCreatedOrUpdated, 2);

    const eventsAfterRecon = (
      await pgRepo.pool.query("SELECT COUNT(*)::int AS cnt FROM finos_events WHERE event_id LIKE 'ingest_razorpay_upi_%'")
    ).rows[0].cnt;
    assert.equal(eventsAfterRecon, eventsBeforeRecon);

    // 4. Checker script against live PostgreSQL verifies PASS
    const pgReport = await verifyRecoveryFromPostgres({
      scenarioData: DEMO_SCENARIO,
      databaseUrl: env.DATABASE_URL,
      requireDuplicateAudit: true
    });
    assert.equal(pgReport.passed, true, `PG recovery verification failed: ${pgReport.failures.join('; ')}`);
    assert.equal(pgReport.metrics.actualNetDeltaPaise, 40_000);
    assert.ok(pgReport.metrics.duplicateAuditCount >= 1);
  } finally {
    await new Promise((resolve) => server.close(resolve));
    await cleanupPostgresScenarioRows(pgRepo.pool);
    await pgRepo.pool.end();
    await pgRepo.appPool.end();
  }
});
