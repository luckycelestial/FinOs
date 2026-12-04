/**
 * P1: Data Minimization Policy Engine.
 * Reduces storage footprint and privacy exposure by pruning old raw telemetry events,
 * redacting verbose metadata, and purging processed outbox rows past retention.
 */

export async function runDataMinimization(
  pool,
  { eventRetentionDays = 30, outboxRetentionDays = 7 } = {}
) {
  if (!pool) {
    return { prunedEvents: 0, redactedEvents: 0, purgedOutbox: 0 };
  }

  const prunedEventsRes = await pool.query(
    `DELETE FROM finos_events
     WHERE timestamp < NOW() - ($1 || ' days')::interval`,
    [String(eventRetentionDays)]
  );

  const redactedEventsRes = await pool.query(
    `UPDATE finos_events
     SET metadata = jsonb_build_object('minimized', true)
     WHERE timestamp < NOW() - interval '7 days'
       AND metadata <> '{"minimized": true}'::jsonb`
  );

  const purgedOutboxRes = await pool.query(
    `DELETE FROM finos_outbox
     WHERE status = 'processed'
       AND processed_at < NOW() - ($1 || ' days')::interval`,
    [String(outboxRetentionDays)]
  );

  return {
    prunedEvents: prunedEventsRes.rowCount || 0,
    redactedEvents: redactedEventsRes.rowCount || 0,
    purgedOutbox: purgedOutboxRes.rowCount || 0,
    policy: { eventRetentionDays, outboxRetentionDays }
  };
}
