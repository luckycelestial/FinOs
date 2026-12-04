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
