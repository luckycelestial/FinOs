import { env } from './config/env.js';
import { createConfiguredApp } from './app.js';
import { processOutboxBatch } from './domain/outboxWorker.js';

const { app, profileRepo } = await createConfiguredApp();

async function reconcileAndStartOutboxWorker() {
  const pool = profileRepo?.pool;
  if (!pool) return;

  try {
    const recovered = await processOutboxBatch(pool, { batchSize: 100 });
    if (recovered.processed > 0) {
      console.log(`[FinOS Recovery] Reconciled ${recovered.processed} pending outbox event(s) on startup.`);
    }
    if (typeof profileRepo.backfillAggregatesIfEmpty === 'function') {
      await profileRepo.backfillAggregatesIfEmpty();
    }
  } catch (err) {
    console.warn(`[FinOS Recovery] Startup reconciliation warning: ${err.message}`);
  }

  const timer = setInterval(async () => {
    try {
      await processOutboxBatch(pool, { batchSize: 50 });
    } catch (_err) {
      // Non-fatal background poll
    }
  }, 15_000);
  timer.unref?.();
}

await reconcileAndStartOutboxWorker();

app.listen(env.PORT, '0.0.0.0', () => {
  console.log(
    `[FinOS Context Engine] Demo API listening on http://0.0.0.0:${env.PORT}/api/v1 (env=${env.NODE_ENV}, storage=${profileRepo.storageType || 'memory'})`
  );
});
