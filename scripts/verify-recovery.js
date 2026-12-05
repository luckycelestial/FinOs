/**
 * Ingestion Recovery Verification Checker (scripts/verify-recovery.js)
 *
 * Guarantees:
 * 1. Computes expected event counts, terminal states, and SUCCESS-only balance sum directly from the scenario file.
 * 2. Verifies zero duplicate event_ids in webhook_inbox and finos_events, exact inbox event count, exact balance sum,
 *    and audit log entries ('webhook_duplicate_skipped') for skipped duplicate webhook deliveries.
 * 3. Prints PASS (exit 0) when all assertions hold, or FAIL (exit 1) with diagnostic details.
 */

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { applyPaymentTransition, deriveBalanceAndViews } from '../backend/src/reliability/paymentStateMachine.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const REPO_ROOT = path.resolve(__dirname, '..');

export function computeExpectedFromScenario(scenarioData) {
  const source = String(scenarioData.source || 'razorpay_upi');
  const events = Array.isArray(scenarioData.events) ? scenarioData.events : [];

  const uniqueEventKeys = new Set();
  const stateByTxn = new Map();
  const txnMetaByTxn = new Map();
  let expectedAppliedCount = 0;

  for (const ev of events) {
    const evSource = String(ev.source || source);
    const eventId = String(ev.eventId);
    const txnRef = String(ev.txnRef || ev.txId || eventId);
    const key = `${evSource}::${eventId}`;
    if (uniqueEventKeys.has(key)) continue;
    uniqueEventKeys.add(key);

    const prevState = stateByTxn.get(txnRef) || null;
    const transition = applyPaymentTransition(prevState, ev.state || ev.targetState);
    if (transition.allowed) {
      expectedAppliedCount += 1;
      stateByTxn.set(txnRef, transition.nextState);
    }

    if (!txnMetaByTxn.has(txnRef)) {
      txnMetaByTxn.set(txnRef, {
        txnRef,
        profileId: ev.profileId || null,
        type: String(ev.type || 'debit').toLowerCase(),
        amountPaise: Math.round(Number(ev.amountPaise ?? 0))
      });
    }
  }

  const finalRecords = [];
  const profileIds = new Set();
  for (const [txnRef, finalState] of stateByTxn.entries()) {
    const meta = txnMetaByTxn.get(txnRef);
    if (meta.profileId) profileIds.add(meta.profileId);
    finalRecords.push({
      ...meta,
      state: finalState
    });
  }

  const overallView = deriveBalanceAndViews(finalRecords, 0);
  const byProfileDeltaPaise = {};
  for (const pid of profileIds) {
    const pView = deriveBalanceAndViews(finalRecords.filter((r) => r.profileId === pid), 0);
    byProfileDeltaPaise[pid] = pView.netDeltaPaise;
  }

  return {
    source,
    uniqueEventCount: uniqueEventKeys.size,
    expectedTxnCount: stateByTxn.size,
    expectedAppliedCount,
    expectedEventIds: events.map((e) => String(e.eventId)),
    expectedNetDeltaPaise: overallView.netDeltaPaise,
    expectedCreditsPaise: overallView.totalCreditsPaise,
    expectedDebitsPaise: overallView.totalDebitsPaise,
    byProfileDeltaPaise
  };
}

export function evaluateRecoveryAssertions({
  expected,
  inboxRows,
  paymentStateRows,
  ledgerEventRows,
  auditDuplicateRows,
  duplicateInboxGroupCount = 0,
  duplicateLedgerGroupCount = 0,
  requireDuplicateAudit = true,
  allowOutOfOrderAppliedVariance = true
}) {
  const failures = [];
  const expectedIdSet = new Set(expected.expectedEventIds);

  const matchingInbox = inboxRows.filter((r) => expectedIdSet.has(String(r.eventId)));
  if (matchingInbox.length !== expected.uniqueEventCount) {
    failures.push(
      `Event count mismatch in webhook_inbox: expected ${expected.uniqueEventCount}, got ${matchingInbox.length}`
    );
  }

  if (duplicateInboxGroupCount > 0) {
    failures.push(`Found ${duplicateInboxGroupCount} duplicate (source, event_id) groups in webhook_inbox`);
  }
  if (duplicateLedgerGroupCount > 0) {
    failures.push(`Found ${duplicateLedgerGroupCount} duplicate event_id groups in finos_events`);
  }

  const ledgerIds = ledgerEventRows.map((r) => String(r.eventId));
  if (new Set(ledgerIds).size !== ledgerIds.length) {
    failures.push(`Duplicate event_id values detected in ledger events`);
  }

  if (!allowOutOfOrderAppliedVariance && ledgerEventRows.length !== expected.expectedAppliedCount) {
    failures.push(
      `Ledger applied event count mismatch: expected ${expected.expectedAppliedCount}, got ${ledgerEventRows.length}`
    );
  } else if (ledgerEventRows.length < expected.expectedTxnCount) {
    failures.push(
      `Ledger applied event count too low: expected at least ${expected.expectedTxnCount}, got ${ledgerEventRows.length}`
    );
  }

  // Recompute actual SUCCESS balance sum independently from payment_states + inbox payload
  const actualView = deriveBalanceAndViews(paymentStateRows, 0);
  if (actualView.netDeltaPaise !== expected.expectedNetDeltaPaise) {
    failures.push(
      `Balance sum mismatch: expected net delta ${expected.expectedNetDeltaPaise} paise from scenario, got ${actualView.netDeltaPaise} paise`
    );
  }

  for (const [pid, expDelta] of Object.entries(expected.byProfileDeltaPaise)) {
    const pView = deriveBalanceAndViews(
      paymentStateRows.filter((r) => r.profileId === pid),
      0
    );
    if (pView.netDeltaPaise !== expDelta) {
      failures.push(
        `Profile ${pid} balance sum mismatch: expected ${expDelta} paise, got ${pView.netDeltaPaise} paise`
      );
    }
  }

  if (requireDuplicateAudit && auditDuplicateRows.length === 0) {
    failures.push('Expected at least 1 audit log entry (webhook_duplicate_skipped) for skipped duplicates, found 0');
  }

  return {
    passed: failures.length === 0,
    failures,
    metrics: {
      inboxEventCount: matchingInbox.length,
      expectedUniqueEventCount: expected.uniqueEventCount,
      ledgerEventCount: ledgerEventRows.length,
      expectedAppliedCount: expected.expectedAppliedCount,
      actualNetDeltaPaise: actualView.netDeltaPaise,
      expectedNetDeltaPaise: expected.expectedNetDeltaPaise,
      duplicateAuditCount: auditDuplicateRows.length
    }
  };
}

export function verifyRecoveryInMemory({
  scenarioData,
  profileRepo,
  authService,
  requireDuplicateAudit = true
}) {
  const expected = computeExpectedFromScenario(scenarioData);
  const expectedIdSet = new Set(expected.expectedEventIds);
  const expectedTxnSet = new Set(scenarioData.events.map((e) => String(e.txnRef)));

  const inboxRows = [...profileRepo.webhookInbox.values()].map((item) => ({
    source: item.source,
    eventId: item.eventId,
    profileId: item.profileId,
    payload: item.payload
  }));

  const payloadByTxn = new Map();
  for (const item of profileRepo.webhookInbox.values()) {
    const p = item.payload || {};
    const ref = String(p.txnRef || p.txId || item.eventId || '').trim();
    if (!ref) continue;
    const hasAmount = p.amountPaise !== undefined || p.amount_paise !== undefined;
    const prev = payloadByTxn.get(ref);
    if (!prev || (hasAmount && !prev.hasAmount)) {
      payloadByTxn.set(ref, { payload: p, hasAmount });
    }
  }

  const paymentStateRows = [];
  for (const rec of profileRepo.paymentStates.values()) {
    if (!expectedTxnSet.has(rec.txnRef)) continue;
    const meta = payloadByTxn.get(rec.txnRef)?.payload || {};
    paymentStateRows.push({
      txnRef: rec.txnRef,
      profileId: rec.profileId,
      state: rec.state,
      type: String(meta.type || 'debit').toLowerCase(),
      amountPaise: Math.round(Number(meta.amountPaise ?? meta.amount_paise ?? 0))
    });
  }

  const ledgerEventRows = [];
  for (const list of Object.values(profileRepo.eventsByProfile || {})) {
    for (const ev of list) {
      const origEventId = ev.metadata?.eventId;
      if (origEventId && expectedIdSet.has(String(origEventId))) {
        ledgerEventRows.push({ eventId: ev.eventId, sourceEventId: origEventId });
      }
    }
  }

  const auditDuplicateRows = (authService.memAuditLogs || []).filter(
    (log) =>
      log.eventType === 'webhook_duplicate_skipped' &&
      (!log.resourceId || expectedIdSet.has(String(log.resourceId)))
  );

  return evaluateRecoveryAssertions({
    expected,
    inboxRows,
    paymentStateRows,
    ledgerEventRows,
    auditDuplicateRows,
    requireDuplicateAudit
  });
}

export async function verifyRecoveryFromPostgres({
  scenarioData,
  databaseUrl,
  requireDuplicateAudit = true
}) {
  const pgModuleUrl = pathToFileURL(path.join(REPO_ROOT, 'backend/node_modules/pg/esm/index.mjs')).href;
  let pg;
  try {
    pg = (await import('pg')).default;
  } catch {
    pg = (await import(pgModuleUrl)).default;
  }

  const expected = computeExpectedFromScenario(scenarioData);
  const expectedEventIds = [...new Set(expected.expectedEventIds)];
  const expectedTxnRefs = [...new Set(scenarioData.events.map((e) => String(e.txnRef)))];
  const expectedLedgerIds = expectedEventIds.map((id) => `ingest_${expected.source}_${id}`);

  const pool = new pg.Pool({ connectionString: databaseUrl });
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    await client.query("SELECT set_config('app.rls_mode', 'system_admin', true)");

    const inboxRes = await client.query(
      `SELECT source, event_id, profile_id, payload
       FROM webhook_inbox
       WHERE event_id = ANY($1::text[])`,
      [expectedEventIds]
    );

    const dupInboxRes = await client.query(
      `SELECT COUNT(*)::int AS cnt FROM (
         SELECT source, event_id FROM webhook_inbox GROUP BY source, event_id HAVING COUNT(*) > 1
       ) t`
    );

    const dupLedgerRes = await client.query(
      `SELECT COUNT(*)::int AS cnt FROM (
         SELECT event_id FROM finos_events GROUP BY event_id HAVING COUNT(*) > 1
       ) t`
    );

    const stateRes = await client.query(
      `SELECT DISTINCT ON (ps.txn_ref)
         ps.txn_ref, ps.profile_id, ps.state, wi.payload
       FROM payment_states ps
       LEFT JOIN webhook_inbox wi
         ON COALESCE(wi.payload->>'txnRef', wi.payload->>'txId', wi.event_id) = ps.txn_ref
       WHERE ps.txn_ref = ANY($1::text[])
       ORDER BY ps.txn_ref,
         (CASE WHEN wi.payload ? 'amountPaise' OR wi.payload ? 'amount_paise' THEN 0 ELSE 1 END),
         wi.received_at DESC`,
      [expectedTxnRefs]
    );

    const ledgerRes = await client.query(
      `SELECT event_id FROM finos_events WHERE event_id = ANY($1::text[])`,
      [expectedLedgerIds]
    );

    const auditRes = await client.query(
      `SELECT audit_id, resource_id, detail
       FROM finos_security_audit_logs
       WHERE event_type = 'webhook_duplicate_skipped'
         AND resource_id = ANY($1::text[])`,
      [expectedEventIds]
    );

    await client.query('COMMIT');

    const inboxRows = inboxRes.rows.map((r) => ({
      source: r.source,
      eventId: r.event_id,
      profileId: r.profile_id,
      payload: r.payload
    }));

    const paymentStateRows = stateRes.rows.map((r) => {
      const meta = r.payload || {};
      return {
        txnRef: r.txn_ref,
        profileId: r.profile_id,
        state: r.state,
        type: String(meta.type || 'debit').toLowerCase(),
        amountPaise: Math.round(Number(meta.amountPaise ?? meta.amount_paise ?? 0))
      };
    });

    const ledgerEventRows = ledgerRes.rows.map((r) => ({ eventId: r.event_id }));
    const auditDuplicateRows = auditRes.rows;

    return evaluateRecoveryAssertions({
      expected,
      inboxRows,
      paymentStateRows,
      ledgerEventRows,
      auditDuplicateRows,
      duplicateInboxGroupCount: dupInboxRes.rows[0]?.cnt || 0,
      duplicateLedgerGroupCount: dupLedgerRes.rows[0]?.cnt || 0,
      requireDuplicateAudit
    });
  } catch (err) {
    await client.query('ROLLBACK').catch(() => {});
    throw err;
  } finally {
    client.release();
    await pool.end();
  }
}

function parseVerifyArgs(argv = process.argv.slice(2)) {
  const opts = {
    scenario: path.join(REPO_ROOT, 'scenarios/demo.json'),
    databaseUrl: process.env.DATABASE_URL || 'postgres://postgres:postgres@127.0.0.1:54322/finos',
    requireDuplicateAudit: true
  };
  for (let i = 0; i < argv.length; i += 1) {
    if (argv[i] === '--scenario' && argv[i + 1]) opts.scenario = path.resolve(argv[++i]);
    else if (argv[i] === '--database-url' && argv[i + 1]) opts.databaseUrl = argv[++i];
    else if (argv[i] === '--no-duplicate-audit') opts.requireDuplicateAudit = false;
  }
  return opts;
}

const isMain = process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);
if (isMain) {
  const opts = parseVerifyArgs();
  const scenarioData = JSON.parse(fs.readFileSync(opts.scenario, 'utf8'));
  verifyRecoveryFromPostgres({
    scenarioData,
    databaseUrl: opts.databaseUrl,
    requireDuplicateAudit: opts.requireDuplicateAudit
  })
    .then((report) => {
      console.log(JSON.stringify(report, null, 2));
      console.log(report.passed ? 'PASS' : 'FAIL');
      process.exit(report.passed ? 0 : 1);
    })
    .catch((err) => {
      console.error('FAIL', err.message);
      process.exit(1);
    });
}
