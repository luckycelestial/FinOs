# FinNest (FinOS) — PostgreSQL Row-Level Security (RLS) Policies

**Migration Script:** [security_schema.sql](file:///home/luckycelestial/Pavithran/G-Pay/backend/src/db/security_schema.sql)  
**Runtime Role:** `finos_app_user` (`NOSUPERUSER`, `NOCREATEDB`, `NOCREATEROLE`, `NOBYPASSRLS`)  
**Session Context Helper:** `finos_is_authorized_profile(target_profile_id TEXT)` using transaction-local `SET LOCAL app.authorized_profile_ids`

## Protected Tables (`ENABLE ROW LEVEL SECURITY` + `FORCE ROW LEVEL SECURITY`)

| Table | Policies | Predicate |
| :--- | :--- | :--- |
| `finos_profiles` | `SELECT`, `INSERT`, `UPDATE`, `DELETE` | `finos_is_authorized_profile(profile_id)` |
| `finos_transactions` | `SELECT`, `INSERT`, `UPDATE`, `DELETE` | `finos_is_authorized_profile(profile_id)` |
| `finos_events` | `ALL` (`USING` + `WITH CHECK`) | `finos_is_authorized_profile(profile_id)` |
| `finos_approvals` | `ALL` (`USING` + `WITH CHECK`) | `finos_is_authorized_profile(teen_profile_id) OR finos_is_authorized_profile(parent_profile_id)` |
| `finos_learned_rules` | `ALL` (`USING` + `WITH CHECK`) | `finos_is_authorized_profile(profile_id)` |
| `finos_daily_aggregates` | `ALL` (`USING` + `WITH CHECK`) | `finos_is_authorized_profile(profile_id)` |
| `finos_monthly_aggregates` | `ALL` (`USING` + `WITH CHECK`) | `finos_is_authorized_profile(profile_id)` |
| `finos_context_cache` | `ALL` (`USING` + `WITH CHECK`) | `finos_is_authorized_profile(profile_id)` |
| `finos_outbox` | `ALL` (`USING` + `WITH CHECK`) | `app.rls_mode = 'system_admin' OR finos_is_authorized_profile(payload->>'profileId')` |
