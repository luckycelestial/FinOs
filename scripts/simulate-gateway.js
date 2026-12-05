/**
 * Payment Gateway Webhook Simulator & Fault-Injection CLI (scripts/simulate-gateway.js)
 *
 * Guarantees:
 * 1. Reads scenario events and signs every request with HMAC-SHA256(timestamp + rawBody).
 * 2. Supports --duplicate, --out-of-order, --bad-signature, --replay-old, and --kill-after N fault injection.
 * 3. With --kill-after N + spawned server (or CRASH_AFTER=N), kills the server with SIGKILL after N events,
 *    restarts cleanly, and replays remaining + duplicate events so idempotency recovery can be verified.
 */

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { spawn } from 'node:child_process';
import { computeWebhookSignature } from '../backend/src/ingestion/ingestRouter.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const REPO_ROOT = path.resolve(__dirname, '..');

export function parseCliArgs(argv = process.argv.slice(2)) {
  const opts = {
    scenario: path.join(REPO_ROOT, 'scenarios/demo.json'),
    url: process.env.INGEST_URL || 'http://127.0.0.1:4000/v1/ingest/webhook',
    secret: process.env.WEBHOOK_SHARED_SECRET || 'finnest-dev-webhook-secret',
    duplicate: false,
    outOfOrder: false,
    badSignature: false,
    replayOld: false,
    killAfter: 0,
    spawnServer: false
  };

  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    if (arg === '--duplicate') opts.duplicate = true;
    else if (arg === '--out-of-order') opts.outOfOrder = true;
    else if (arg === '--bad-signature') opts.badSignature = true;
    else if (arg === '--replay-old') opts.replayOld = true;
    else if (arg === '--spawn-server') opts.spawnServer = true;
    else if (arg === '--kill-after' && argv[i + 1]) {
      opts.killAfter = Number.parseInt(argv[++i], 10) || 0;
    } else if (arg.startsWith('--kill-after=')) {
      opts.killAfter = Number.parseInt(arg.split('=')[1], 10) || 0;
    } else if (arg === '--scenario' && argv[i + 1]) {
      opts.scenario = path.resolve(argv[++i]);
    } else if (arg === '--url' && argv[i + 1]) {
      opts.url = argv[++i];
    } else if (arg === '--secret' && argv[i + 1]) {
      opts.secret = argv[++i];
    }
  }
  return opts;
}

export function buildEventStream(scenarioData, { duplicate = false, outOfOrder = false } = {}) {
  const source = scenarioData.source || 'razorpay_upi';
  let events = (scenarioData.events || []).map((ev) => ({
    source,
    ...ev
  }));

  if (outOfOrder) {
    // Group by txnRef; deliver terminal SUCCESS/FAILED before PENDING so late PENDING triggers ignored_stale,
    // while keeping SUCCESS before REFUNDED so final terminal balances still converge deterministically.
    const byTxn = new Map();
    for (const ev of events) {
      if (!byTxn.has(ev.txnRef)) byTxn.set(ev.txnRef, []);
      byTxn.get(ev.txnRef).push(ev);
    }
    const reordered = [];
    for (const list of byTxn.values()) {
      if (list.length >= 2 && list[0].state === 'PENDING' && (list[1].state === 'SUCCESS' || list[1].state === 'FAILED')) {
        reordered.push(list[1], list[0], ...list.slice(2));
      } else {
        reordered.push(...list);
      }
    }
    events = reordered;
  }

  if (duplicate && events.length > 0) {
    // Inject exact duplicates (same source + eventId) after their initial emission
    const withDups = [];
    for (let i = 0; i < events.length; i += 1) {
      withDups.push(events[i]);
      if (i % 3 === 0) {
        withDups.push({ ...events[i], _injectedDuplicate: true });
      }
    }
    events = withDups;
  }

  return events;
}

export async function postSignedEvent({
  url,
  event,
  secret,
  timestamp = String(Date.now()),
  overrideSignature = null
}) {
  const rawBody = JSON.stringify(event);
  const signature =
    overrideSignature !== null
      ? overrideSignature
      : computeWebhookSignature({ timestamp, rawBody, secret });

  const response = await fetch(url, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'X-Webhook-Timestamp': String(timestamp),
      'X-Webhook-Signature': signature,
      'X-Webhook-Source': String(event.source || 'razorpay_upi')
    },
    body: rawBody
  });

  const text = await response.text();
  let json = null;
  try {
    json = JSON.parse(text);
  } catch {
    json = { raw: text };
  }
  return { statusCode: response.status, body: json };
}

async function waitForHealth(baseUrl, timeoutMs = 8000) {
  const healthUrl = `${baseUrl.replace(/\/+$/, '')}/api/v1/health`;
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    try {
      const res = await fetch(healthUrl);
      if (res.ok) return;
    } catch {
      // Server still booting
    }
    await new Promise((r) => setTimeout(r, 100));
  }
  throw new Error(`Timed out waiting for server health at ${healthUrl}`);
}

function spawnBackendServer({ port, crashAfter = 0, envOverrides = {} }) {
  const serverPath = path.join(REPO_ROOT, 'backend/src/server.js');
  const childEnv = {
    ...process.env,
    PORT: String(port),
    ENABLE_INGESTION: 'true',
    NODE_ENV: process.env.NODE_ENV || 'development',
    ...envOverrides
  };
  if (crashAfter > 0) {
    childEnv.CRASH_AFTER = String(crashAfter);
  } else {
    delete childEnv.CRASH_AFTER;
  }

  const child = spawn(process.execPath, [serverPath], {
    cwd: path.join(REPO_ROOT, 'backend'),
    env: childEnv,
    stdio: ['ignore', 'pipe', 'pipe']
  });

  let exitSignal = null;
  let exitCode = null;
  const exitPromise = new Promise((resolve) => {
    child.on('exit', (code, signal) => {
      exitCode = code;
      exitSignal = signal;
      resolve({ code, signal });
    });
  });

  return {
    child,
    exitPromise,
    getExit: () => ({ code: exitCode, signal: exitSignal })
  };
}

export async function runSimulator(opts) {
  const scenarioData = JSON.parse(fs.readFileSync(opts.scenario, 'utf8'));
  const events = buildEventStream(scenarioData, {
    duplicate: opts.duplicate,
    outOfOrder: opts.outOfOrder
  });

  const results = {
    sent: 0,
    applied: 0,
    duplicates: 0,
    ignoredStale: 0,
    rejectedBadSignature: 0,
    rejectedReplayOld: 0,
    crashObserved: false,
    crashSignal: null,
    responses: []
  };

  let targetUrl = opts.url;
  let managedServer = null;

  try {
    if (opts.spawnServer) {
      const parsedPort = Number(process.env.SIMULATOR_PORT || 4199);
      targetUrl = `http://127.0.0.1:${parsedPort}/v1/ingest/webhook`;
      managedServer = spawnBackendServer({ port: parsedPort, crashAfter: opts.killAfter });
      await waitForHealth(`http://127.0.0.1:${parsedPort}`);
    }

    if (opts.badSignature && events.length > 0) {
      const badRes = await postSignedEvent({
        url: targetUrl,
        event: { ...events[0], eventId: `${events[0].eventId}_badsig` },
        secret: opts.secret,
        overrideSignature: '0'.repeat(64)
      });
      if (badRes.statusCode === 401) results.rejectedBadSignature += 1;
      results.responses.push({ kind: 'bad-signature', ...badRes });
    }

    if (opts.replayOld && events.length > 0) {
      const oldTs = String(Date.now() - 10 * 60 * 1000);
      const oldRes = await postSignedEvent({
        url: targetUrl,
        event: { ...events[0], eventId: `${events[0].eventId}_oldts` },
        secret: opts.secret,
        timestamp: oldTs
      });
      if (oldRes.statusCode === 401) results.rejectedReplayOld += 1;
      results.responses.push({ kind: 'replay-old', ...oldRes });
    }

    let crashTriggeredIndex = -1;
    for (let i = 0; i < events.length; i += 1) {
      const ev = events[i];
      try {
        const res = await postSignedEvent({ url: targetUrl, event: ev, secret: opts.secret });
        results.sent += 1;
        results.responses.push({ eventId: ev.eventId, ...res });
        if (res.body?.status === 'applied') results.applied += 1;
        else if (res.body?.status === 'duplicate') results.duplicates += 1;
        else if (res.body?.status === 'ignored_stale') results.ignoredStale += 1;
      } catch (err) {
        if (opts.killAfter > 0) {
          crashTriggeredIndex = i;
          results.crashObserved = true;
          if (managedServer) {
            const exitInfo = await managedServer.exitPromise;
            results.crashSignal = exitInfo.signal;
          }
          break;
        }
        throw err;
      }
    }

    // After fault-injection SIGKILL, restart cleanly (if spawned) and replay from crash point - 1 (testing idempotency too)
    if (results.crashObserved && managedServer) {
      const parsedPort = Number(process.env.SIMULATOR_PORT || 4199);
      managedServer = spawnBackendServer({ port: parsedPort, crashAfter: 0 });
      await waitForHealth(`http://127.0.0.1:${parsedPort}`);

      const replayStart = Math.max(0, crashTriggeredIndex);
      for (let i = replayStart; i < events.length; i += 1) {
        const ev = events[i];
        const res = await postSignedEvent({ url: targetUrl, event: ev, secret: opts.secret });
        results.sent += 1;
        results.responses.push({ eventId: ev.eventId, replayedAfterCrash: true, ...res });
        if (res.body?.status === 'applied') results.applied += 1;
        else if (res.body?.status === 'duplicate') results.duplicates += 1;
        else if (res.body?.status === 'ignored_stale') results.ignoredStale += 1;
      }
    }
  } finally {
    if (managedServer?.child && !managedServer.child.killed) {
      managedServer.child.kill('SIGTERM');
    }
  }

  return results;
}

const isMain = process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);
if (isMain) {
  const opts = parseCliArgs();
  runSimulator(opts)
    .then((summary) => {
      console.log(JSON.stringify({ ok: true, ...summary, responsesCount: summary.responses.length }, null, 2));
    })
    .catch((err) => {
      console.error('Simulator failed:', err);
      process.exit(1);
    });
}
