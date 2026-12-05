# FinNest (FinOS) — Prioritized Implementation Backlog

## Top 20 Issues to Resolve Before Next Hackathon Review

1. **`STATIC-021` (P0 / Critical):** Implement JWT/session authentication & per-profile tenant isolation (`demoGuard.js` -> real auth middleware).
2. **`STATIC-005` (P0 / High):** Backfill `finos_daily_aggregates`, `finos_monthly_aggregates`, and `finos_outbox` during seed and route all balance/txn mutations through `appendTransactionIncremental`.
3. **`STATIC-003` (P0 / High):** Connect `assistantService.js` to `neo4jGraphRepository` so business receivable/payable queries reflect Neo4j data.
4. **`STATIC-007` (P0 / High):** Make `InvestmentsScreen` and `investments` module dynamically compute portfolio & fund values from completed SIP transactions.
5. **`STATIC-008` (P0 / High):** Replace static `cash_flow_prediction` bars in `DynamicPersonaModules.jsx` with live `forecastEngine` + Neo4j Business Graph totals.
6. **`STATIC-014` (P0 / High):** Unify `ProfilePage` Family Members editor with Neo4j `/api/v1/graph/:profileId/family` so there is one source of truth.
7. **`STATIC-018` (P0 / High):** Add a guarded `setInterval` background outbox worker in `backend/src/server.js` using `processOutboxBatch`.
8. **`STATIC-023` (P0 / High):** Add startup ledger & outbox reconciliation in `server.js` for crash recovery.
9. **`STATIC-022` (P1 / High):** Build an `InfrastructureConsole` UI displaying live `/health`, `/system/outbox/stats`, `/aggregates`, `BENCHMARK_REPORT.md` metrics, and failure/SDK controls.
10. **`STATIC-006` (P1 / Medium):** Fix `categorizationEngine.js` precedence so explicit `Supplier Payment` / business party categories are not overridden by `"Metro"` Travel regex.
11. **`STATIC-002` (P1 / Medium):** Wire `TransactionHistoryModal` to server-paginated `GET /api/v1/transactions/:profileId` and backend `/export` CSV.
12. **`STATIC-001` (P1 / Medium):** Render `moduleState.createdSplits` inside `split_bills` and `PersonalScreen` with settle actions.
13. **`STATIC-015` (P1 / Medium):** Sync `ProfilePage` `intent.goals` with `SavingsScreen` `customGoals` (`savingsModel.js`).
14. **`STATIC-016` (P1 / Medium):** Route `handleSimulateIncoming` through `POST /api/v1/transactions/:profileId` (`type: 'credit'`).
15. **`STATIC-004` (P1 / Medium):** Link `spending_limit` guardrails to Neo4j `below_18` child nodes across `vikram` and `velraj`.
16. **`STATIC-009` (P2 / Medium):** Track `settledEmis` in `moduleState` so paid EMIs show `Paid` status.
17. **`STATIC-010` (P2 / Medium):** Compute `family_budget` bucket `spent` totals dynamically from completed transactions.
18. **`STATIC-011` (P2 / Medium):** Track `settledBills` and `settledExpenses` in `moduleState` for `household_bills` and `inventory_expenses`.
19. **`STATIC-013` (P2 / Medium):** Execute transaction creation inside `ProcessingPage` rather than after the fixed 2.1s animation timer.
20. **`STATIC-017` (P2 / Medium):** Consume `GET /api/v1/aggregates/:profileId` in `PersonaDashboard` (`Total Insights`) for daily/monthly spend charts.

*(Remaining items: `STATIC-019` Automated Data Minimization Scheduler [P2], `STATIC-020` Cold Archival UI/Scheduler [P2], `STATIC-012` Dynamic Salary Allocation Bar [P3], `STATIC-024` Regulated NPCI/AA/Bank Integrations [External Dependency].)*

---

## Dependency-Aware Implementation Order

1. **Wave 1 — Data Integrity & Truth Unification (P0):** `STATIC-005` -> `STATIC-016` -> `STATIC-014` -> `STATIC-015` -> `STATIC-018` -> `STATIC-023`
2. **Wave 2 — Auth & Security Boundary (P0):** `STATIC-021`
3. **Wave 3 — Dynamic Financial Modules & Intelligence Fixes (P1):** `STATIC-003` -> `STATIC-006` -> `STATIC-007` -> `STATIC-008` -> `STATIC-002` -> `STATIC-001` -> `STATIC-004`
4. **Wave 4 — Remaining Static Modules & Infra Console (P2/P3):** `STATIC-017` -> `STATIC-022` -> `STATIC-019` -> `STATIC-020` -> `STATIC-009` -> `STATIC-010` -> `STATIC-011` -> `STATIC-013` -> `STATIC-012`
