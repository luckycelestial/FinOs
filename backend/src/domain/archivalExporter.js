import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';

/**
 * P2: Cold-Data Archival Object Storage & ClickHouse Export Generator.
 * Exports cold transactions to compressed `.jsonl.gz` files + ClickHouse DDL/manifest.
 */

export const CLICKHOUSE_ANALYTICS_DDL = `
CREATE DATABASE IF NOT EXISTS finos_analytics;

CREATE TABLE IF NOT EXISTS finos_analytics.transactions (
  txn_id String,
  profile_id LowCardinality(String),
  entity_id LowCardinality(String),
  payment_source LowCardinality(String),
  type LowCardinality(String),
  amount_paise Int64,
  category LowCardinality(String),
  status LowCardinality(String),
  timestamp DateTime64(3, 'UTC')
) ENGINE = MergeTree()
PARTITION BY toYYYYMM(timestamp)
ORDER BY (profile_id, timestamp, txn_id);
`.trim();

export async function archiveColdTransactions(
  pool,
  { archiveDir, olderThanDays = 90, batchLimit = 5000 } = {}
) {
  const targetDir = archiveDir || path.resolve(process.cwd(), 'archive');
  fs.mkdirSync(targetDir, { recursive: true });

  const ddlPath = path.join(targetDir, 'clickhouse_schema.sql');
  fs.writeFileSync(ddlPath, `${CLICKHOUSE_ANALYTICS_DDL}\n`);

  if (!pool) {
    return { exportedRows: 0, archiveFile: null, clickhouseDdl: ddlPath };
  }

  const res = await pool.query(
    `SELECT txn_id, profile_id, entity_id, payment_source, type, amount_paise, category, status, timestamp
     FROM finos_transactions
     WHERE timestamp < NOW() - ($1 || ' days')::interval
     ORDER BY timestamp ASC
     LIMIT $2`,
    [String(olderThanDays), batchLimit]
  );

  if (res.rowCount === 0) {
    return { exportedRows: 0, archiveFile: null, clickhouseDdl: ddlPath };
  }

  const lines = res.rows
    .map((r) =>
      JSON.stringify({
        txn_id: r.txn_id,
        profile_id: r.profile_id,
        entity_id: r.entity_id,
        payment_source: r.payment_source,
        type: r.type,
        amount_paise: Number(r.amount_paise),
        category: r.category,
        status: r.status,
        timestamp: new Date(r.timestamp).toISOString()
      })
    )
    .join('\n');

  const filename = `finos-cold-archive-${Date.now()}.jsonl.gz`;
  const archiveFile = path.join(targetDir, filename);
  fs.writeFileSync(archiveFile, zlib.gzipSync(Buffer.from(`${lines}\n`, 'utf8')));

  return {
    exportedRows: res.rowCount,
    archiveFile,
    clickhouseDdl: ddlPath
  };
}
