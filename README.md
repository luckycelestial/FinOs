# FinOS — Adaptive Financial Experience Infrastructure (Stage 1)

**FinOS** is an adaptive financial intelligence infrastructure built on top of a mock UPI payment engine. Rather than rendering static screens, FinOS evaluates each user's **Identity**, **Behaviour**, **Context**, and **Intent** through a deterministic backend **Financial Context Engine** to dynamically rank features, prioritize modules, and generate explainable financial insights.

> [!IMPORTANT]
> **Demo Simulation Notice**
> All balances, UPI handles, QR codes, demo PIN checks (`1234`), and context snapshots are local/demo-only simulations. FinOS **does NOT connect to real banks, real UPI networks, or payment gateways**, and never collects real banking credentials or PINs.

---

## Architecture Overview

- **Frontend (`src/`)**: React 18 + Vite + Lucide React + Vanilla CSS (`finos.css`, `mockPayment.css`).
  - Preserves the 5-step simulated UPI flow (`QRScanner` → `AmountPage` → `PinPage` → `ProcessingPage` → `PaymentSuccess`) and integer-paise local ledger state (`src/utils/money.js`).
  - Integrates with the backend via `src/services/finosApi.js` and `src/hooks/useFinancialContext.js`, with automatic fallback to `src/config/personaEngine.js` when the backend is unavailable.
  - Includes a **Context Engine Inspector** (`SlidersHorizontal` icon) displaying component score breakdowns and live Pin/Unpin overrides.
- **Backend (`backend/`)**: Node.js + Express + Zod modular monolith.
  - Pure SDK-ready domain core in `backend/src/domain/` (`featureRegistry.js`, `contextEngine.js`, `rankingEngine.js`, `insightEngine.js`, `behaviourTracker.js`, `contextService.js`, `money.js`) with zero Express/React/browser dependencies.
  - Replaceable repository contracts (`profileRepository.js`, `eventRepository.js`) backed by `demoDataRepository.js` for Stage 1.
  - Versioned REST APIs under `/api/v1/*` (see [backend/API_CONTRACTS.md](backend/API_CONTRACTS.md)).

---

## Running Locally

### 1. Start the Backend Context Engine
```bash
cd backend
npm install
npm run dev
```
Runs at `http://localhost:4000/api/v1` (health check: `GET /api/v1/health`).

### 2. Start the Frontend
```bash
npm install
npm run dev
```
Runs at `http://localhost:5173` (or next free port).

### 3. Run Tests & Production Build
```bash
# Backend unit + API + integrity tests
cd backend && npm test

# Frontend production build
npm run build
```

---

## IF-01 Unified Transaction History & Payment Status
- **Standardized Transaction Model**: Integer-paise amounts, ISO 8601 timestamps, bank account IDs separated from payment sources (`finos`, `google_pay`, `phonepe`, `paytm`, `other`), and `statusHistory`.
- **Lifecycle State Machine**: Enforces valid transitions (`initiated`, `processing`, `pending`, `successful`, `failed`, `cancelled`, `reversed`, `refunded`), single-execution balance updates, and duplicate refund prevention.
- **Full History Explorer (`TransactionHistoryModal.jsx`)**: Search, multi-criteria filtering, sorting, date grouping, incremental pagination, calculated summary, detailed view, editable notes/categories, downloadable simulated receipts, and formula-safe CSV export.

## Stage 2 Visible Financial Intelligence
- **Payment Preflight Engine (`AmountPage.jsx` + `POST /api/v1/payments/assess`)**: Evaluates balance, category budget excess, upcoming EMI/bill commitments, parental restrictions, and statistical unusual amounts before entering PIN.
- **Financial Future Timeline (`ForecastTimelineCard.jsx`)**: 7/30/90-day balance curves, 13-week business working capital projection, shortage date/amount alerts, and non-mutating What-If Scenario Simulator.
- **Real-Time Parental Approvals (`/api/v1/approvals` + SSE stream)**: Shared `pending → approved → completed` approval requests bound to merchant, integer-paise amount, and `paymentIntentId` (single-use, preventing replay).
- **Transaction Intelligence & Entity Separation (`TransactionHistoryModal.jsx`)**: Deterministic categorization, confidence/ambiguity checks, learned correction memory, and Personal/Business/Internal separation.
- **Anomaly Detection (`FinancialAlertsSection.jsx`)**: Statistical unusual-activity alerts explicitly distinguished from fraud verdicts.
- **Context-Aware Financial Assistant (`AssistantModal.jsx`)**: Floating assistant (`Bot`) backed by deterministic financial tools (`POST /api/v1/assistant/query`).

## Dual Student Personalization Demo
Switch to **College Student** in the top mode switcher and toggle between:
- **Student A • Hostel**: High cafeteria & bill-split activity → prioritizes **Food Budget** and **Split Bills** above **Travel & Pass**.
- **Student B • Day Scholar**: High metro/fuel spending & commute goals → prioritizes **Travel & Pass** above **Food Budget**.

Click the **Context Engine Inspector** icon (`SlidersHorizontal`) or tap the insight banner to inspect exact scoring weights (`Persona 30%`, `Behaviour 30%`, `Urgency 25%`, `Goal 15%`), ranking reasons, and pin overrides.

---

## Attribution
Frontend payment flow originally derived from and extends the educational mock UPI simulation repository (`VELU2616/G-Pay`). Upstream mock payment mechanics, audio synthesizer, and receipt generation are preserved.
