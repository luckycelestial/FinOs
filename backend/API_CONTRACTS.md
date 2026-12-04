# FinOS — API Contracts (Stage 1 + Stage 2, Demo Only)

Base URL: `http://localhost:4000/api/v1` (proxied on `/api/v1` by Vite dev server)

> **Demo Boundary Notice**: All endpoints carry `demoOnly: true` and `X-FinOS-Environment: demo-only`. Client-submitted snapshots remain non-authoritative until Stage 3 authentication, PostgreSQL persistence, and double-entry ledger accounting are implemented.

---

## Stage 1 Context & Feature Endpoints

- `GET /health` — Service readiness and `configVersion`.
- `GET /profiles` — Lists all 6 seeded profiles (`teenager`, `student_hostel`, `student_dayscholar`, `professional`, `parent`, `business`).
- `GET /profiles/:profileId` — Returns profile identity, permissions, intent, and financial snapshot.
- `PATCH /profiles/:profileId/preferences` — Updates `pinnedFeatures`, `dismissedFeatures`, `priorities`, and `goals`.
- `POST /profiles/:profileId/snapshot` — Accepts validated demo-only client snapshot (`balancePaise`, completed `transactions`, `modules`).
- `POST /events` — Ingests & deduplicates behaviour events; strips sensitive fields (`pin`, `upiPin`, `otp`, `password`, `credentials`).
- `GET /context/:profileId` — Evaluated 4-dimension financial context.
- `GET /context/:profileId/dashboard` — Zod-validated ranked quick actions, ranked module IDs, insights, scores, and explanations.
- `GET /context/:profileId/insights` — Deterministic financial insights.
- `GET /context/:profileId/explanation` — Component score breakdowns (`personaRelevance`, `behaviour`, `urgency`, `goalRelevance`).
- `GET /features` — Centralized feature registry.

---

## Stage 2 Visible Intelligence Endpoints

### 1. `POST /payments/assess` (Payment Preflight Engine)
Evaluates balance, parental spending limits, category budgets, upcoming commitments, savings impact, categorization, and statistical unusual spend before proceeding to PIN.
```json
{
  "profileId": "student_hostel",
  "amountPaise": 45000,
  "merchant": { "name": "Campus Cafeteria Mock", "upiId": "cafeteria@mockupi", "category": "Food" },
  "note": "Dinner",
  "approvalId": null,
  "paymentIntentId": "intent_123"
}
```
Returns `allowedToProceed`, `requiresApproval`, `categorization`, `anomaly`, `checks` (`info` | `warning` | `blocking`), and `summary`.

### 2. `GET /context/:profileId/forecast` & `POST /context/:profileId/forecast/simulate`
Computes deterministic 7/30/90-day projections (and 13-week business projections), `minimumProjectedBalancePaise`, `firstShortageDate`, `shortageAmountPaise`, `commitmentsTimeline`, and `suggestedActions`.
Scenario simulation (`new_purchase`, `delay_expense`, `collect_invoice`, `change_recurring`, `increase_savings`) returns `scenarioResult` without mutating stored balances.

### 3. `GET /context/:profileId/anomalies`
Returns statistical `unusual_activity` alerts (distinct from suspected/confirmed fraud) when `>= 3` completed debits exist.

### 4. Shared Parental Approvals
- `GET /approvals?profileId=...` — Lists approval requests (automatically transitions expired requests).
- `GET /approvals/stream` — Server-Sent Events (`event: approval_update`) for real-time Parent ↔ Teenager updates.
- `POST /approvals` — Creates a `pending` request bound to `paymentIntentId`, `merchant`, and `amountPaise`.
- `POST /approvals/:requestId/resolve` — Authorized `parent` resolves (`approved` | `declined`). Non-parent actors receive `403`.
- `POST /approvals/:requestId/complete` — Verifies binding and atomically marks `completed` (prevents reuse with `409`).

### 5. Transaction Intelligence
- `POST /transactions/categorize` — Deterministic categorization, confidence score, ambiguity flag, and entity summary (`personalPaise`, `businessPaise`, `internalTransfersPaise`).
- `POST /transactions/learn` — Saves user category/entity correction per merchant key.

### 6. Context-Aware Financial Assistant
- `POST /assistant/query` — Routes natural-language questions through deterministic financial tools (`get_balance`, `get_transactions`, `get_category_expenses`, `get_budget_utilization`, `get_upcoming_commitments`, `get_cashflow_forecast`, `get_savings_goals`, `get_pending_approvals`, `get_business_invoices`, `get_ranking_explanations`, `simulate_purchase_impact`). Optional LLM rephrasing only if `OPENAI_API_KEY` is configured on backend.

### 7. Demo Reset
- `POST /demo/reset` — Resets all backend demo profiles, events, approvals, and learned category rules.

---

## IF-01: Unified Transaction History & Payment Status Endpoints

- `GET /transactions/:profileId` — Query params: `q`, `status`, `type`, `category`, `bankAccountId`, `paymentSource`, `dateFrom`, `dateTo`, `minAmount`, `maxAmount`, `sortBy`, `page`, `limit`. Returns filtered transactions, summary (`totalIncomePaise`, `totalExpensesPaise`, `netCashFlowPaise`, `refundTotalsPaise`, counts), and facets.
- `GET /transactions/:profileId/export` — Exports filtered transactions for `:profileId` as `text/csv` with formula-injection protection.
- `GET /transactions/:profileId/:txnId` — Single transaction detail with `statusHistory` and `originalTxnId` / `refundedByTxnId`.
- `POST /transactions/:profileId` — Idempotent transaction recording (`idempotencyKey`) with insufficient-funds rejection (`409`).
- `PATCH /transactions/:profileId/:txnId` — Updates `note`, `category`, `subcategory`, `entityId` without altering amount or UTR.
- `POST /transactions/:profileId/:txnId/status` — Enforces `VALID_STATUS_TRANSITIONS` and applies balance change once when settling to `successful`.
- `POST /transactions/:profileId/:txnId/refund` — Creates linked `refund` / `reversal` credit once (`409` on duplicate).
