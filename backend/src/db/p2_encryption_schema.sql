-- FinNest Security Phase 2: Envelope Key Storage & Resumable Rotation Jobs

CREATE TABLE IF NOT EXISTS finos_encryption_keys (
  key_id TEXT PRIMARY KEY,
  workspace_id TEXT NOT NULL,
  key_version INTEGER NOT NULL,
  kek_version TEXT NOT NULL,
  wrapped_dek TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'retired', 'revoked')),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  rotated_at TIMESTAMPTZ,
  UNIQUE (workspace_id, key_version)
);

CREATE INDEX IF NOT EXISTS idx_finos_enc_keys_ws_status ON finos_encryption_keys (workspace_id, status);

CREATE TABLE IF NOT EXISTS finos_key_rotation_jobs (
  job_id TEXT PRIMARY KEY,
  workspace_id TEXT NOT NULL,
  target_key_id TEXT NOT NULL,
  target_key_version INTEGER NOT NULL,
  last_processed_txn_id TEXT,
  processed_count INTEGER NOT NULL DEFAULT 0,
  status TEXT NOT NULL DEFAULT 'running' CHECK (status IN ('running', 'completed', 'failed')),
  error_message TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

GRANT SELECT, INSERT, UPDATE, DELETE ON finos_encryption_keys, finos_key_rotation_jobs TO finos_app_user;
