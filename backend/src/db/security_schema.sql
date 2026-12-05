-- FinNest Security Phase 1: Identity, Workspaces, RBAC, Audit Logs & PostgreSQL RLS

CREATE TABLE IF NOT EXISTS finos_users (
  user_id TEXT PRIMARY KEY,
  email TEXT UNIQUE NOT NULL,
  password_hash TEXT NOT NULL,
  display_name TEXT NOT NULL,
  is_demo BOOLEAN NOT NULL DEFAULT FALSE,
  is_infra_admin BOOLEAN NOT NULL DEFAULT FALSE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS finos_workspaces (
  workspace_id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  workspace_type TEXT NOT NULL CHECK (workspace_type IN ('personal', 'family', 'business')),
  owner_user_id TEXT NOT NULL REFERENCES finos_users(user_id) ON DELETE CASCADE,
  linked_profile_id TEXT,
  is_demo BOOLEAN NOT NULL DEFAULT FALSE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_finos_workspaces_profile ON finos_workspaces (linked_profile_id);
CREATE INDEX IF NOT EXISTS idx_finos_workspaces_owner ON finos_workspaces (owner_user_id);

CREATE TABLE IF NOT EXISTS finos_workspace_memberships (
  membership_id TEXT PRIMARY KEY,
  workspace_id TEXT NOT NULL REFERENCES finos_workspaces(workspace_id) ON DELETE CASCADE,
  user_id TEXT NOT NULL REFERENCES finos_users(user_id) ON DELETE CASCADE,
  role TEXT NOT NULL,
  permissions JSONB NOT NULL DEFAULT '[]'::jsonb,
  status TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'revoked')),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (workspace_id, user_id)
);

CREATE INDEX IF NOT EXISTS idx_finos_memberships_user_status ON finos_workspace_memberships (user_id, status);

CREATE TABLE IF NOT EXISTS finos_sessions (
  session_id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES finos_users(user_id) ON DELETE CASCADE,
  token_hash TEXT UNIQUE NOT NULL,
  csrf_token TEXT NOT NULL,
  active_workspace_id TEXT REFERENCES finos_workspaces(workspace_id) ON DELETE SET NULL,
  expires_at TIMESTAMPTZ NOT NULL,
  revoked_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  last_seen_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_finos_sessions_user ON finos_sessions (user_id, revoked_at, expires_at);

CREATE TABLE IF NOT EXISTS finos_security_audit_logs (
  audit_id BIGSERIAL PRIMARY KEY,
  correlation_id TEXT NOT NULL,
  user_id TEXT,
  session_id TEXT,
  event_type TEXT NOT NULL,
  resource_type TEXT,
  resource_id TEXT,
  workspace_id TEXT,
  outcome TEXT NOT NULL CHECK (outcome IN ('allowed', 'denied', 'success', 'failure')),
  detail JSONB NOT NULL DEFAULT '{}'::jsonb,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_finos_sec_audit_ts ON finos_security_audit_logs (created_at DESC);
CREATE INDEX IF NOT EXISTS idx_finos_sec_audit_user ON finos_security_audit_logs (user_id, created_at DESC);

-- Add ownership & demo boundary columns to finos_profiles
ALTER TABLE finos_profiles ADD COLUMN IF NOT EXISTS owner_user_id TEXT;
ALTER TABLE finos_profiles ADD COLUMN IF NOT EXISTS workspace_id TEXT;
ALTER TABLE finos_profiles ADD COLUMN IF NOT EXISTS is_demo BOOLEAN NOT NULL DEFAULT TRUE;

CREATE INDEX IF NOT EXISTS idx_finos_profiles_owner ON finos_profiles (owner_user_id);

-- Restricted non-superuser, NOBYPASSRLS application role
DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'finos_app_user') THEN
    CREATE ROLE finos_app_user LOGIN PASSWORD 'finos_app_secret_pw' NOSUPERUSER NOCREATEDB NOCREATEROLE NOBYPASSRLS;
  END IF;
END $$;

GRANT USAGE ON SCHEMA public TO finos_app_user;
GRANT SELECT, INSERT, UPDATE, DELETE ON ALL TABLES IN SCHEMA public TO finos_app_user;
GRANT USAGE, SELECT ON ALL SEQUENCES IN SCHEMA public TO finos_app_user;
ALTER DEFAULT PRIVILEGES IN SCHEMA public GRANT SELECT, INSERT, UPDATE, DELETE ON TABLES TO finos_app_user;
ALTER DEFAULT PRIVILEGES IN SCHEMA public GRANT USAGE, SELECT ON SEQUENCES TO finos_app_user;

-- Helper function for RLS: checks whether a profile_id is in the transaction-scoped authorized list
CREATE OR REPLACE FUNCTION finos_is_authorized_profile(target_profile_id TEXT)
RETURNS BOOLEAN
LANGUAGE SQL
STABLE
AS $$
  SELECT
    COALESCE(current_setting('app.rls_mode', true), '') = 'system_admin'
    OR target_profile_id = ANY(
      string_to_array(COALESCE(current_setting('app.authorized_profile_ids', true), ''), ',')
    );
$$;

-- Enable and FORCE Row-Level Security on all sensitive financial tables
ALTER TABLE finos_profiles ENABLE ROW LEVEL SECURITY;
ALTER TABLE finos_profiles FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS finos_profiles_rls_select ON finos_profiles;
DROP POLICY IF EXISTS finos_profiles_rls_insert ON finos_profiles;
DROP POLICY IF EXISTS finos_profiles_rls_update ON finos_profiles;
DROP POLICY IF EXISTS finos_profiles_rls_delete ON finos_profiles;
CREATE POLICY finos_profiles_rls_select ON finos_profiles FOR SELECT USING (finos_is_authorized_profile(profile_id));
CREATE POLICY finos_profiles_rls_insert ON finos_profiles FOR INSERT WITH CHECK (finos_is_authorized_profile(profile_id));
CREATE POLICY finos_profiles_rls_update ON finos_profiles FOR UPDATE USING (finos_is_authorized_profile(profile_id)) WITH CHECK (finos_is_authorized_profile(profile_id));
CREATE POLICY finos_profiles_rls_delete ON finos_profiles FOR DELETE USING (finos_is_authorized_profile(profile_id));

ALTER TABLE finos_transactions ENABLE ROW LEVEL SECURITY;
ALTER TABLE finos_transactions FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS finos_txns_rls_select ON finos_transactions;
DROP POLICY IF EXISTS finos_txns_rls_insert ON finos_transactions;
DROP POLICY IF EXISTS finos_txns_rls_update ON finos_transactions;
DROP POLICY IF EXISTS finos_txns_rls_delete ON finos_transactions;
CREATE POLICY finos_txns_rls_select ON finos_transactions FOR SELECT USING (finos_is_authorized_profile(profile_id));
CREATE POLICY finos_txns_rls_insert ON finos_transactions FOR INSERT WITH CHECK (finos_is_authorized_profile(profile_id));
CREATE POLICY finos_txns_rls_update ON finos_transactions FOR UPDATE USING (finos_is_authorized_profile(profile_id)) WITH CHECK (finos_is_authorized_profile(profile_id));
CREATE POLICY finos_txns_rls_delete ON finos_transactions FOR DELETE USING (finos_is_authorized_profile(profile_id));

ALTER TABLE finos_events ENABLE ROW LEVEL SECURITY;
ALTER TABLE finos_events FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS finos_events_rls_all ON finos_events;
CREATE POLICY finos_events_rls_all ON finos_events FOR ALL USING (finos_is_authorized_profile(profile_id)) WITH CHECK (finos_is_authorized_profile(profile_id));

ALTER TABLE finos_approvals ENABLE ROW LEVEL SECURITY;
ALTER TABLE finos_approvals FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS finos_approvals_rls_all ON finos_approvals;
CREATE POLICY finos_approvals_rls_all ON finos_approvals FOR ALL
  USING (finos_is_authorized_profile(teen_profile_id) OR finos_is_authorized_profile(parent_profile_id))
  WITH CHECK (finos_is_authorized_profile(teen_profile_id) OR finos_is_authorized_profile(parent_profile_id));

ALTER TABLE finos_learned_rules ENABLE ROW LEVEL SECURITY;
ALTER TABLE finos_learned_rules FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS finos_learned_rls_all ON finos_learned_rules;
CREATE POLICY finos_learned_rls_all ON finos_learned_rules FOR ALL USING (finos_is_authorized_profile(profile_id)) WITH CHECK (finos_is_authorized_profile(profile_id));

ALTER TABLE finos_daily_aggregates ENABLE ROW LEVEL SECURITY;
ALTER TABLE finos_daily_aggregates FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS finos_daily_agg_rls_all ON finos_daily_aggregates;
CREATE POLICY finos_daily_agg_rls_all ON finos_daily_aggregates FOR ALL USING (finos_is_authorized_profile(profile_id)) WITH CHECK (finos_is_authorized_profile(profile_id));

ALTER TABLE finos_monthly_aggregates ENABLE ROW LEVEL SECURITY;
ALTER TABLE finos_monthly_aggregates FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS finos_monthly_agg_rls_all ON finos_monthly_aggregates;
CREATE POLICY finos_monthly_agg_rls_all ON finos_monthly_aggregates FOR ALL USING (finos_is_authorized_profile(profile_id)) WITH CHECK (finos_is_authorized_profile(profile_id));

ALTER TABLE finos_context_cache ENABLE ROW LEVEL SECURITY;
ALTER TABLE finos_context_cache FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS finos_cache_rls_all ON finos_context_cache;
CREATE POLICY finos_cache_rls_all ON finos_context_cache FOR ALL USING (finos_is_authorized_profile(profile_id)) WITH CHECK (finos_is_authorized_profile(profile_id));

ALTER TABLE finos_outbox ENABLE ROW LEVEL SECURITY;
ALTER TABLE finos_outbox FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS finos_outbox_rls_all ON finos_outbox;
CREATE POLICY finos_outbox_rls_all ON finos_outbox FOR ALL
  USING (
    COALESCE(current_setting('app.rls_mode', true), '') = 'system_admin'
    OR finos_is_authorized_profile(COALESCE(payload->>'profileId', ''))
  )
  WITH CHECK (
    COALESCE(current_setting('app.rls_mode', true), '') = 'system_admin'
    OR finos_is_authorized_profile(COALESCE(payload->>'profileId', ''))
  );
