-- FinOS Persistent Schema for Supabase PostgreSQL (Demo Database)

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

CREATE INDEX IF NOT EXISTS idx_finos_txns_profile_ts
  ON finos_transactions (profile_id, timestamp DESC);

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
