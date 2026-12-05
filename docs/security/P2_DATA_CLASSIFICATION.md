# FinNest (FinOS) — Security Phase 2 Data Classification Registry

**Registry Source:** [dataClassification.js](file:///home/luckycelestial/Pavithran/G-Pay/backend/src/security/dataClassification.js)

| Field | Level | Label | App Encryption | Retention | Authorized Consumers |
| :--- | :---: | :--- | :---: | :--- | :--- |
| `featureRegistry.features` | 0 | `PUBLIC` | No | Indefinite | All UI clients, Context Engine |
| `system.metrics.runtime` | 1 | `INTERNAL` | No | Rolling window | `infra_admin` |
| `finos_transactions.txn_id` | 1 | `INTERNAL` | No | 7 years | Authorized workspace members |
| `finos_transactions.amount_paise` | 2 | `CONFIDENTIAL` | No (SQL/RLS) | 7 years | Authorized workspace members, Forecast/Insight/Aggregates |
| `finos_profiles.balance_paise` | 2 | `CONFIDENTIAL` | No (SQL/RLS) | Account lifetime + 7y | Authorized workspace members, Preflight/Forecast |
| `finos_daily_aggregates.totals` | 2 | `CONFIDENTIAL` | No (SQL/RLS) | 7 years | Authorized workspace members |
| `finos_transactions.merchant.upiId` | 3 | `RESTRICTED` | **AES-256-GCM** | 7 years | `transactions:read` |
| `finos_transactions.note` | 3 | `RESTRICTED` | **AES-256-GCM** | 7 years | `transactions:read` |
| `finos_transactions.bank_account_label` | 3 | `RESTRICTED` | **AES-256-GCM** | Account lifetime | `transactions:read` |
| `finos_profiles.family_members.upiId` | 3 | `RESTRICTED` | **AES-256-GCM** | Membership lifetime | `family_admin`, `parent_guardian` |
| `finos_approvals.merchant_and_note` | 3 | `RESTRICTED` | **AES-256-GCM** | 2 years | `dependent`, `parent_guardian`, `family_admin` |
