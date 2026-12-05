# FinNest (FinOS) — Security Phase 1 Initial Audit

**Audit Date:** 2026-12-05  
**Scope:** Full-stack security review of `/home/luckycelestial/Pavithran/G-Pay` prior to Phase 1 hardening.

---

## 1. Existing Security Posture Summary

| Area | Pre-Phase 1 State | Risk |
| :--- | :--- | :--- |
| **Authentication** | `demoGuard.js` sets `X-FinOS-Auth-Status: unauthenticated-demo`; `/api/v1/auth/onboard` updates profile display name without password, token, or session. | **Critical** |
| **Session & Token Management** | None. No HttpOnly cookies, JWTs, session table, expiration, or revocation. | **Critical** |
| **Authorization (RBAC / BOLA)** | Zero authorization middleware. Any caller can pass any `:profileId` in URLs/bodies (`GET /transactions/velraj`, `PATCH /profiles/velraj/settings`, `POST /demo/reset`). | **Critical** |
| **Personas vs Security Roles** | `persona` (`teenager`, `student`, `professional`, `parent`, `business`) and `ageGroup` are stored in `finos_profiles.identity` with no separate security role or workspace membership table. | **High** |
| **PostgreSQL Isolation & RLS** | Connects as `postgres` superuser (`BYPASSRLS`); zero RLS policies on `finos_profiles`, `finos_transactions`, `finos_events`, `finos_approvals`, `finos_daily_aggregates`, etc. | **Critical** |
| **Neo4j Access Control** | `Neo4jGraphRepository` queries by client-supplied `:profileId` with no auth/membership check or `isDemo` boundary. | **High** |
| **Infrastructure & Admin Endpoints** | `/api/v1/system/metrics`, `/system/outbox/*`, `/system/minimize`, `/system/archive`, `/system/failure-lab`, and `/demo/reset` are completely public. | **Critical** |
| **SSE & Event Streams** | `/api/v1/approvals/stream` broadcasts all approval updates globally without authentication or profile filtering. | **High** |
| **Frontend State & `localStorage`** | `MockPayment.jsx` stores `finos_onboarded_user_v1` and `finos_profile_ledgers_v3` in `localStorage` and switches profiles client-side. | **Medium** |

---

## 2. Specific Vulnerability Inventory

1. **VULN-01 (BOLA / IDOR):** Every `/api/v1/*/:profileId` endpoint trusts `req.params.profileId` or `req.body.profileId` without verifying caller ownership.
2. **VULN-02 (Broken Function-Level Auth):** Administrative & destructive endpoints (`/system/minimize`, `/system/archive`, `/system/outbox/process`, `/demo/reset`, `/approvals/:id/resolve`) have zero role checks.
3. **VULN-03 (Missing Auth & Session Lifecycle):** No user registration, password hashing, login, logout, session expiration, or revocation exists.
4. **VULN-04 (PostgreSQL Superuser + No RLS):** Application connects as `postgres` with no Row-Level Security policies or transaction-scoped identity context.
5. **VULN-05 (Unauthorized Graph Traversal):** `/graph/:profileId/family` and `/graph/:profileId/business` accept arbitrary `profileId` from any caller.
6. **VULN-06 (Global SSE Leakage):** `/api/v1/approvals/stream` streams approval events to unauthenticated subscribers.
7. **VULN-07 (Demo / Production Boundary Absence):** No `is_demo` isolation prevents demo personas from colliding with real user workspaces.
8. **VULN-08 (Zero Security Audit Telemetry):** No `finos_security_audit_logs` table records logins, failed auth, permission denials, or membership changes.
