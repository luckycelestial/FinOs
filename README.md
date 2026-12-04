# FinOS — Adaptive Financial Operating System

**FinOS** is a mobile-first, pure OLED black adaptive financial OS built around a **Financial Context Engine**, **PostgreSQL** persistent storage, and **Neo4j** relationship graphs. A user onboards once into a unified interface and accesses **Personal** (including **Savings** and **Investments**), **Family** (Neo4j household graph), **Business** (Neo4j supplier & customer network), **Insights & Forecast**, and a **UPI Scanner + Payment Flow** (supporting both safe Demo PIN simulation and live `upi://pay` intent handoff).

> [!IMPORTANT]
> **Demo Simulation & Real UPI Handoff Notice**
> - All simulated balances, demo PIN checks (`1234`), and mock merchants (`@mock`) run locally with zero real banking credentials.
> - Scanning or entering a real VPA (e.g., `@okicici`, `@ybl`) enables **UPI App (Real)** handoff via `upi://pay?...` so your phone's installed UPI app (Google Pay, PhonePe, Paytm, BHIM) handles PIN entry and settlement. FinOS never touches real UPI PINs.

---

## Key Capabilities

### 1. Single-Path Onboarding & Unified Workspaces
- **Onboarding (`OnboardingScreen.jsx`)**: Unified sign-in at `/` capturing Name, Occupation, fixed Age Group (`Above 18` or `Below 18 — Parental Guarded`), and optional Business Name, persisted to PostgreSQL and Neo4j (`POST /api/v1/auth/onboard`).
- **Personal (`PersonalScreen` + `SavingsScreen` + `InvestmentsScreen`)**: Salary allocation, EMIs, split bills, savings goals with 1-tap `+₹` boosts, and mutual fund / SIP top-ups.
- **Family Graph (`FamilyGraphScreen` + Neo4j)**: Interactive SVG household graph (`(:Person)-[:FAMILY_MEMBER]->(:Person)`), add/remove members (locked for Below-18 accounts), monthly allowance totals, and 1-tap allowance transfers.
- **Business Graph (`BusinessGraphScreen` + Neo4j)**: Interactive supplier & customer network (`(:Supplier)-[:SUPPLIES_TO]->(:Business)-[:SELLS_TO]->(:Customer)`), payable/receivable totals, add parties, pay suppliers via UPI, and settle customer receivables.
- **Profile & Governance (`ProfilePage.jsx`)**: Immutable age-tier enforcement (`403` on backend if a Below-18 account attempts to escalate to Above-18 or alter guardian limits), family & goal management, and feature pinning.

### 2. Scanning, Custom Keypad & Post-Payment Flow
- **Auto-Camera QR Scanner (`QRScanner.jsx` + `RealQrCode.jsx`)**: Opens the rear camera automatically on entry using `BarcodeDetector` + `jsQR` to decode real `upi://pay?...` QR codes, with a **Mock QR** button (`Mock QR > <Merchant>`) and **Upload QR** gallery decoder below.
- **Custom OLED Amount Keypad (`AmountPage.jsx`)**: Built-in numeric keypad, `+₹` quick chips, **Payment Preflight Intelligence** (`POST /api/v1/payments/assess`), Below-18 parental approval gating, and a **UPI App (Real) / Demo PIN (1234)** rail toggle.
- **Animated Paid Screen & Post-Payment Split (`PaymentSuccess.jsx`)**: Emerald ripple & stroke-draw checkmark animation, transaction receipt (`Txn ID` & `UTR`), and inline **Split This Expense** panel (`2–5 people`, per-person share, Web Share / clipboard export).
- **Charging Stand Mode**: 180° viewport flip toggle (`RotateCw`) in the header.

### 3. Backend Intelligence, Storage & Reliability
- **PostgreSQL Persistence (`postgresRepository.js` + `schema.sql`)**: Stores profiles, transactions, behaviour events, parental approvals, and learned categorization rules (`finos` DB on Supabase PostgreSQL Docker `127.0.0.1:54322`).
- **Neo4j Graph Store (`neo4jGraphRepository.js`)**: Stores Family & Business supplier/customer relationship graphs (`finos_neo4j` on `bolt://127.0.0.1:7687`), with automatic in-memory fallback for unit tests.
- **IF-01 Unified Transaction History (`transactionService.js` + `TransactionHistoryModal.jsx`)**: Integer-paise math (`money.js`), strict payment lifecycle transitions (`pending`, `successful`, `failed`, `cancelled`, `reversed`, `refunded`), idempotent recording, one-time refunds, search/filters, and formula-safe CSV export.
- **Stage 1 & Stage 2 Intelligence (`backend/src/domain/`)**: 4-dimension Context Engine (`Identity`, `Behaviour`, `Context`, `Intent`), 7/30/90-day & 13-week cash-flow forecasting + What-If simulator (`ForecastTimelineCard.jsx`), anomaly alerts (`FinancialAlertsSection.jsx`), and deterministic Financial Assistant (`AssistantModal.jsx`).

---

## Tech Stack
- **Frontend**: React 18, Vite 6, Lucide React, `qrcode`, `jsqr`, `canvas-confetti`, Vanilla CSS (`src/finos.css`, `src/mockPayment.css`).
- **Backend**: Node.js (ES Modules), Express, Zod, `pg`, `neo4j-driver`.
- **Databases**: PostgreSQL 17 (Supabase Docker) & Neo4j 5.26.0 Docker.

---

## Running Locally

### 1. Environment & Databases
Configure `backend/.env` (see [backend/.env.example](backend/.env.example)):
```env
PORT=4000
NODE_ENV=development
DATABASE_URL=postgresql://postgres:postgres@127.0.0.1:54322/finos
NEO4J_URI=bolt://127.0.0.1:7687
NEO4J_USER=neo4j
NEO4J_PASSWORD=finos1234
```
If Neo4j isn't running yet, start it with Docker:
```bash
docker run -d --name finos_neo4j -p 7474:7474 -p 7687:7687 -e NEO4J_AUTH=neo4j/finos1234 neo4j:5.26.0
```

### 2. Start the Backend
```bash
cd backend
npm install
npm start
```
API runs at `http://localhost:4000/api/v1` (health check: `GET /api/v1/health`, contracts: [backend/API_CONTRACTS.md](backend/API_CONTRACTS.md)).

### 3. Start the Frontend
```bash
npm install
npm run dev
```
App runs at `http://localhost:5173` (or `5174` if `5173` is occupied).

### 4. Run Tests & Production Build
```bash
# Backend unit, API, preflight, IF-01 & governance tests
cd backend && npm test

# Frontend integration, UPI parser & SSR render tests
node --test tests/frontendIntegration.test.js

# Production Vite build
npm run build
```

---

## Attribution
Frontend payment flow originally derived from and extends `VELU2616/G-Pay`.
