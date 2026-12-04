-- FinOS Persistent Schema for Supabase PostgreSQL

CREATE TABLE IF NOT EXISTS finos_profiles (
  profile_id TEXT PRIMARY KEY,
  display_name TEXT NOT NULL,
  subtitle TEXT NOT NULL DEFAULT '',
  identity JSONB NOT NULL,
  permissions JSONB NOT NULL,
  intent JSONB NOT NULL,
  balance_paise BIGINT NOT NULL DEFAULT 0,
  modules JSONB NOT NULL DEFAULT '{}'::jsonb,
  family_members JSONB NOT NULL DEFAULT '[]'::jsonb,
  last_ranked_order JSONB NOT NULL DEFAULT '[]'::jsonb,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS finos_transactions (
  txn_id TEXT PRIMARY KEY,
  profile_id TEXT NOT NULL REFERENCES finos_profiles(profile_id) ON DELETE CASCADE,
  entity_id TEXT NOT NULL DEFAULT 'personal',
  bank_account_id TEXT NOT NULL,
  bank_account_label TEXT NOT NULL DEFAULT '',
  payment_source TEXT NOT NULL DEFAULT 'finos',
  type TEXT NOT NULL,
  amount_paise BIGINT NOT NULL,
  currency TEXT NOT NULL DEFAULT 'INR',
  merchant JSONB NOT NULL,
  category TEXT NOT NULL DEFAULT 'General',
  subcategory TEXT,
  note TEXT NOT NULL DEFAULT '',
  timestamp TIMESTAMPTZ NOT NULL,
  status TEXT NOT NULL,
  status_history JSONB NOT NULL DEFAULT '[]'::jsonb,
  utr TEXT NOT NULL,
  payment_method TEXT NOT NULL DEFAULT 'UPI',
  idempotency_key TEXT,
  original_txn_id TEXT,
  refunded_by_txn_id TEXT,
  ingestion_source TEXT NOT NULL DEFAULT 'demo_seed',
  balance_applied BOOLEAN NOT NULL DEFAULT TRUE,
  ambiguous BOOLEAN NOT NULL DEFAULT FALSE,
  simulated BOOLEAN NOT NULL DEFAULT TRUE
);

-- P0: Composite indexes for database-level filtering, sorting & keyset/offset pagination
CREATE INDEX IF NOT EXISTS idx_finos_txns_profile_ts
  ON finos_transactions (profile_id, timestamp DESC);

CREATE INDEX IF NOT EXISTS idx_finos_txns_profile_status_ts
  ON finos_transactions (profile_id, status, timestamp DESC);

CREATE INDEX IF NOT EXISTS idx_finos_txns_profile_cat_ts
  ON finos_transactions (profile_id, category, timestamp DESC);

CREATE INDEX IF NOT EXISTS idx_finos_txns_profile_source_ts
  ON finos_transactions (profile_id, payment_source, timestamp DESC);

CREATE INDEX IF NOT EXISTS idx_finos_txns_profile_amount
  ON finos_transactions (profile_id, amount_paise);

-- P0: Daily & Monthly Aggregation Tables (updated incrementally)
CREATE TABLE IF NOT EXISTS finos_daily_aggregates (
  profile_id TEXT NOT NULL REFERENCES finos_profiles(profile_id) ON DELETE CASCADE,
  day_date DATE NOT NULL,
  txn_count INTEGER NOT NULL DEFAULT 0,
  total_debit_paise BIGINT NOT NULL DEFAULT 0,
  total_credit_paise BIGINT NOT NULL DEFAULT 0,
  categories JSONB NOT NULL DEFAULT '{}'::jsonb,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  PRIMARY KEY (profile_id, day_date)
);

CREATE TABLE IF NOT EXISTS finos_monthly_aggregates (
  profile_id TEXT NOT NULL REFERENCES finos_profiles(profile_id) ON DELETE CASCADE,
  month_key TEXT NOT NULL,
  txn_count INTEGER NOT NULL DEFAULT 0,
  total_debit_paise BIGINT NOT NULL DEFAULT 0,
  total_credit_paise BIGINT NOT NULL DEFAULT 0,
  categories JSONB NOT NULL DEFAULT '{}'::jsonb,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  PRIMARY KEY (profile_id, month_key)
);

-- P1: Transactional Outbox for reliable background processing
CREATE TABLE IF NOT EXISTS finos_outbox (
  outbox_id BIGSERIAL PRIMARY KEY,
  aggregate_type TEXT NOT NULL,
  aggregate_id TEXT NOT NULL,
  event_type TEXT NOT NULL,
  payload JSONB NOT NULL DEFAULT '{}'::jsonb,
  status TEXT NOT NULL DEFAULT 'pending',
  attempts INTEGER NOT NULL DEFAULT 0,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  processed_at TIMESTAMPTZ
);

CREATE INDEX IF NOT EXISTS idx_finos_outbox_pending
  ON finos_outbox (status, created_at ASC)
  WHERE status = 'pending';

-- P1: Cached Financial Context (avoids recalculating dashboard on every hit)
CREATE TABLE IF NOT EXISTS finos_context_cache (
  profile_id TEXT PRIMARY KEY REFERENCES finos_profiles(profile_id) ON DELETE CASCADE,
  config_version TEXT NOT NULL,
  payload JSONB NOT NULL,
  computed_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  expires_at TIMESTAMPTZ NOT NULL
);

CREATE TABLE IF NOT EXISTS finos_events (
  event_id TEXT PRIMARY KEY,
  profile_id TEXT NOT NULL REFERENCES finos_profiles(profile_id) ON DELETE CASCADE,
  event_type TEXT NOT NULL,
  feature_id TEXT,
  timestamp TIMESTAMPTZ NOT NULL,
  metadata JSONB NOT NULL DEFAULT '{}'::jsonb,
  ranking_weight_multiplier REAL NOT NULL DEFAULT 1.0
);

CREATE INDEX IF NOT EXISTS idx_finos_events_profile_ts
  ON finos_events (profile_id, timestamp DESC);

CREATE TABLE IF NOT EXISTS finos_approvals (
  request_id TEXT PRIMARY KEY,
  teen_profile_id TEXT NOT NULL,
  parent_profile_id TEXT NOT NULL,
  payment_intent_id TEXT NOT NULL,
  merchant JSONB NOT NULL,
  amount_paise BIGINT NOT NULL,
  note TEXT NOT NULL DEFAULT '',
  created_at TIMESTAMPTZ NOT NULL,
  expires_at TIMESTAMPTZ NOT NULL,
  status TEXT NOT NULL,
  resolved_by TEXT,
  resolved_at TIMESTAMPTZ,
  resolution_note TEXT,
  completed_txn_id TEXT
);

CREATE TABLE IF NOT EXISTS finos_learned_rules (
  profile_id TEXT NOT NULL REFERENCES finos_profiles(profile_id) ON DELETE CASCADE,
  merchant_key TEXT NOT NULL,
  category TEXT NOT NULL,
  entity_type TEXT NOT NULL,
  PRIMARY KEY (profile_id, merchant_key)
);

-- P2: Time-Based Partitioned Ledger Table (Monthly Range Partitions)
CREATE TABLE IF NOT EXISTS finos_transactions_partitioned (
  txn_id TEXT NOT NULL,
  profile_id TEXT NOT NULL,
  entity_id TEXT NOT NULL DEFAULT 'personal',
  payment_source TEXT NOT NULL DEFAULT 'finos',
  type TEXT NOT NULL,
  amount_paise BIGINT NOT NULL,
  category TEXT NOT NULL DEFAULT 'General',
  status TEXT NOT NULL,
  timestamp TIMESTAMPTZ NOT NULL,
  PRIMARY KEY (profile_id, timestamp, txn_id)
) PARTITION BY RANGE (timestamp);

CREATE TABLE IF NOT EXISTS finos_txns_part_2026_10
  PARTITION OF finos_transactions_partitioned
  FOR VALUES FROM ('2026-10-01T00:00:00Z') TO ('2026-11-01T00:00:00Z');

CREATE TABLE IF NOT EXISTS finos_txns_part_2026_11
  PARTITION OF finos_transactions_partitioned
  FOR VALUES FROM ('2026-11-01T00:00:00Z') TO ('2026-12-01T00:00:00Z');

CREATE TABLE IF NOT EXISTS finos_txns_part_2026_12
  PARTITION OF finos_transactions_partitioned
  FOR VALUES FROM ('2026-12-01T00:00:00Z') TO ('2027-01-01T00:00:00Z');

CREATE TABLE IF NOT EXISTS finos_txns_part_default
  PARTITION OF finos_transactions_partitioned DEFAULT;
