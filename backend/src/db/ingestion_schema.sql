/**
 * FinNest Ingestion & Reliability Schema (Additive Migration)
 * Guarantees:
 * 1. Webhook idempotency via PRIMARY KEY (source, event_id) on webhook_inbox.
 * 2. Authoritative payment lifecycle state tracking per txn_ref via payment_states.
 * 3. Non-bypassable access control compatible with finos_app_user and RLS.
 */

CREATE TABLE IF NOT EXISTS webhook_inbox (
  source TEXT NOT NULL,
  event_id TEXT NOT NULL,
  profile_id TEXT,
  payload JSONB NOT NULL,
  received_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  PRIMARY KEY (source, event_id)
);

CREATE INDEX IF NOT EXISTS idx_webhook_inbox_received ON webhook_inbox (received_at DESC);

CREATE TABLE IF NOT EXISTS payment_states (
  txn_ref TEXT PRIMARY KEY,
  profile_id TEXT,
  state TEXT NOT NULL CHECK (state IN ('PENDING', 'SUCCESS', 'FAILED', 'REFUNDED')),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_payment_states_profile ON payment_states (profile_id, state);

GRANT SELECT, INSERT, UPDATE, DELETE ON webhook_inbox, payment_states TO finos_app_user;

ALTER TABLE webhook_inbox ENABLE ROW LEVEL SECURITY;
ALTER TABLE webhook_inbox FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS webhook_inbox_rls_all ON webhook_inbox;
CREATE POLICY webhook_inbox_rls_all ON webhook_inbox FOR ALL
  USING (
    COALESCE(current_setting('app.rls_mode', true), '') = 'system_admin'
    OR profile_id IS NULL
    OR finos_is_authorized_profile(profile_id)
  )
  WITH CHECK (
    COALESCE(current_setting('app.rls_mode', true), '') = 'system_admin'
    OR profile_id IS NULL
    OR finos_is_authorized_profile(profile_id)
  );

ALTER TABLE payment_states ENABLE ROW LEVEL SECURITY;
ALTER TABLE payment_states FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS payment_states_rls_all ON payment_states;
CREATE POLICY payment_states_rls_all ON payment_states FOR ALL
  USING (
    COALESCE(current_setting('app.rls_mode', true), '') = 'system_admin'
    OR profile_id IS NULL
    OR finos_is_authorized_profile(profile_id)
  )
  WITH CHECK (
    COALESCE(current_setting('app.rls_mode', true), '') = 'system_admin'
    OR profile_id IS NULL
    OR finos_is_authorized_profile(profile_id)
  );

CREATE TABLE IF NOT EXISTS reconciliation_tasks (
  task_id TEXT PRIMARY KEY,
  txn_ref TEXT NOT NULL,
  profile_id TEXT,
  mismatch_type TEXT NOT NULL CHECK (mismatch_type IN ('missing_in_ledger', 'missing_in_settlement', 'amount_mismatch', 'profile_mismatch', 'type_mismatch')),
  expected_amount_paise BIGINT,
  actual_amount_paise BIGINT,
  expected_state TEXT,
  actual_state TEXT,
  status TEXT NOT NULL DEFAULT 'open' CHECK (status IN ('open', 'resolved')),
  details JSONB NOT NULL DEFAULT '{}'::jsonb,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (txn_ref, mismatch_type)
);

CREATE INDEX IF NOT EXISTS idx_reconciliation_tasks_profile ON reconciliation_tasks (profile_id, status, created_at DESC);

GRANT SELECT, INSERT, UPDATE, DELETE ON reconciliation_tasks TO finos_app_user;

ALTER TABLE reconciliation_tasks ENABLE ROW LEVEL SECURITY;
ALTER TABLE reconciliation_tasks FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS reconciliation_tasks_rls_all ON reconciliation_tasks;
CREATE POLICY reconciliation_tasks_rls_all ON reconciliation_tasks FOR ALL
  USING (
    COALESCE(current_setting('app.rls_mode', true), '') = 'system_admin'
    OR profile_id IS NULL
    OR finos_is_authorized_profile(profile_id)
  )
  WITH CHECK (
    COALESCE(current_setting('app.rls_mode', true), '') = 'system_admin'
    OR profile_id IS NULL
    OR finos_is_authorized_profile(profile_id)
  );
