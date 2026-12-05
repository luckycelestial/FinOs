# FinNest (FinOS) — Security Phase 1 Architecture

## 1. Defense-in-Depth Request Pipeline
Every incoming API request flows through 4 enforcement gates:
1. **Authentication (`attachAuthContext` + `requireAuth`):** Extracts `finos_sid` HttpOnly cookie or `Authorization: Bearer` token, validates SHA-256 `token_hash` in `finos_sessions` (expiration & `revoked_at`), and builds `req.authContext`. Rejects invalid/missing sessions with `401`.
2. **CSRF Protection (`requireCsrf`):** Validates `X-CSRF-Token` against the session's `csrf_token` for all cookie-authenticated mutating requests (`403` on mismatch).
3. **Centralized RBAC (`requirePermission`):** Evaluates workspace-scoped permissions (`hasPermission(authContext, permission, targetWorkspaceId)`) from `finos_workspace_memberships`, separating adaptive UI personas from security roles (`403` on denial).
4. **Workspace & Profile Isolation (`requireProfileAccess`):** Verifies the target `:profileId` belongs to `req.authContext.authorizedProfileIds` and enforces the `is_demo` boundary (`403` on cross-tenant/cross-profile access).
5. **PostgreSQL Row-Level Security (`withRlsTransaction` + `finos_app_user`):** Runtime queries connect as the restricted `NOSUPERUSER NOBYPASSRLS` role `finos_app_user` inside a transaction that sets `SET LOCAL app.current_user_id` and `SET LOCAL app.authorized_profile_ids` via `AsyncLocalStorage`, preventing connection-pool identity leakage.

## 2. Authentication & Session Design
- **Password Hashing:** Argon2id (`memoryCost: 65536`, `timeCost: 3`, `parallelism: 1`) via `argon2` (`backend/src/security/authService.js`).
- **Browser Sessions:** `HttpOnly`, `SameSite=Lax` (`Secure` in production) `finos_sid` cookie + `finos_csrf` double-submit token, 24h TTL, session rotation (`/auth/refresh`), and server-side revocation (`/auth/logout`).
- **Isolated Demo Mode:** `POST /api/v1/auth/demo-login` is restricted to `is_demo = TRUE` synthetic profiles and disabled in production (`NODE_ENV === 'production'`).
