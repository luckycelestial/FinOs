/**
 * P1: Transactional Outbox Background Processor.
 * Drains pending rows from `finos_outbox` reliably using FOR UPDATE SKIP LOCKED.
 */

export async function processOutboxBatch(pool, { batchSize = 50, onEvent } = {}) {
  if (!pool) return { processed: 0, remaining: 0 };
  const client = await pool.connect();
  let processedRows = [];

  try {
    await client.query('BEGIN');
    const res = await client.query(
      `SELECT outbox_id, aggregate_type, aggregate_id, event_type, payload, attempts
       FROM finos_outbox
       WHERE status = 'pending'
       ORDER BY outbox_id ASC
       LIMIT $1
       FOR UPDATE SKIP LOCKED`,
      [batchSize]
    );

    if (res.rowCount > 0) {
      const ids = res.rows.map((r) => r.outbox_id);
      if (typeof onEvent === 'function') {
        for (const row of res.rows) {
          await onEvent(row);
        }
      }
      await client.query(
        `UPDATE finos_outbox
         SET status = 'processed', attempts = attempts + 1, processed_at = NOW()
         WHERE outbox_id = ANY($1::bigint[])`,
        [ids]
      );
      processedRows = res.rows;
    }

    await client.query('COMMIT');
  } catch (err) {
    await client.query('ROLLBACK');
    throw err;
  } finally {
    client.release();
  }

  const remRes = await pool.query(
    `SELECT COUNT(*)::int AS cnt FROM finos_outbox WHERE status = 'pending'`
  );

  return {
    processed: processedRows.length,
    remaining: remRes.rows[0]?.cnt || 0
  };
}

export async function getOutboxStats(pool) {
  if (!pool) return { pending: 0, processed: 0 };
  const res = await pool.query(
    `SELECT
       COUNT(*) FILTER (WHERE status = 'pending')::int AS pending,
       COUNT(*) FILTER (WHERE status = 'processed')::int AS processed
     FROM finos_outbox`
  );
  return res.rows[0] || { pending: 0, processed: 0 };
}
