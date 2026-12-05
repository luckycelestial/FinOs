# FinNest (FinOS) — Security Phase 2 Initial Data Protection Audit

**Audit Date:** 2026-12-05  
**Scope:** End-to-end inspection of sensitive data at rest, in caches, in transit, in logs, and in exports following Phase 1 implementation.

---

## 1. Phase 1 Verification Findings
- **Verified Working:** Argon2id authentication (`finos_users`), HttpOnly sessions (`finos_sessions`), CSRF tokens, workspace-scoped RBAC (`permissions.js`), PostgreSQL `finos_app_user` (`NOBYPASSRLS`) with `FORCE ROW LEVEL SECURITY` on 9 tables, and `finos_security_audit_logs`.
- **Unresolved / Storage-Level Gaps Identified for Phase 2:**
  1. **PostgreSQL Plaintext Restricted Fields:** `finos_transactions.merchant` (contains `upiId`, payee name), `finos_transactions.note`, `finos_transactions.bank_account_label`, `finos_profiles.family_members` (contains member `upiId`), and `finos_approvals.merchant` / `note` are stored as unencrypted plaintext/JSONB in PostgreSQL. A raw DB snapshot or backup leak exposes all PII and UPI identifiers.
  2. **No Envelope Encryption / Key Management:** No KEK/DEK hierarchy, key versioning, key rotation, or AAD binding exists.
  3. **Browser `localStorage` Caching:** `MockPayment.jsx` persists `finos_profile_ledgers_v3` and `finos_onboarded_user_v1` in `localStorage` for offline demo fallback; while no auth tokens/passwords/PINs are stored there, production mode should minimize client-side financial caching.
  4. **Outbox & Cache Payloads:** `finos_outbox.payload` stores `{ profileId, amountPaise, status, category }` (Level 2 only — no UPI IDs/notes) and `finos_context_cache` stores ranked feature IDs and insights (protected by RLS, must remain free of Level 3 Restricted identifiers).
  5. **CSV Exports & Logs:** `exportTransactionsCsv` includes `merchantName`, `merchantUpiId`, and `note`; these are gated by `reports:export` permission, and `behaviourTracker.sanitizeMetadata` strips `pin`/`otp`/`password` from telemetry logs.

## 2. Phase 2 Protection Targets
- **PostgreSQL Restricted Fields:** Encrypt `upiId`, `note`, `bankAccountLabel`, and sensitive merchant/family contact fields using workspace-scoped **AES-256-GCM DEKs** with immutable AAD binding (`workspaceId`, `recordId`, `fieldName`, `schemaVersion`).
- **Preserve Scalability:** Keep `amount_paise`, `status`, `timestamp`, `profile_id`, `entity_id`, and `category` queryable for SQL `WHERE`, `LIMIT/OFFSET`, `COUNT(*) OVER()`, and `finos_daily_aggregates` / `finos_monthly_aggregates`.
