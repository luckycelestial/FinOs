# FinNest (FinOS) — Security Phase 1 Permission Matrix

| Security Role | `transactions:read` | `transactions:create` | `budgets:manage` | `goals:manage` | `family:manage_members` | `family:view_shared_expenses` | `allowances:manage` | `approvals:request` | `approvals:decide` | `business:read_financials` | `business:manage_invoices` | `business:manage_inventory` | `reports:export` | `console:access` |
| :--- | :---: | :---: | :---: | :---: | :---: | :---: | :---: | :---: | :---: | :---: | :---: | :---: | :---: | :---: |
| `individual_owner` | Yes | Yes | Yes | Yes | — | — | — | — | — | — | — | — | Yes | — |
| `family_admin` | Yes | Yes | Yes | Yes | Yes | Yes | Yes | — | Yes | — | — | — | Yes | — |
| `parent_guardian` | Yes | Yes | Yes | — | — | Yes | Yes | — | Yes | — | — | — | Yes | — |
| `dependent` | Yes | Yes | — | Yes | — | — | — | Yes | — | — | — | — | — | — |
| `business_owner` | Yes | Yes | Yes | Yes | Yes | Yes | Yes | — | Yes | Yes | Yes | Yes | Yes | — |
| `business_admin` | Yes | Yes | — | — | — | — | — | — | — | Yes | Yes | Yes | Yes | — |
| `business_accountant` | Yes | — | — | — | — | — | — | — | — | Yes | Yes | — | Yes | — |
| `business_employee` | Yes | Yes | — | — | — | — | — | — | — | — | — | — | — | — |
| `infra_admin` | — | — | — | — | — | — | — | — | — | — | — | — | — | Yes |

*(Implemented in `backend/src/security/permissions.js` with deny-by-default evaluation scoped to the target workspace.)*
