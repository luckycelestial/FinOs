# DESIGN.md — FinOS Design System ("The Digital Revolution")

> **Scope:** Authoritative UI/UX specification for **FinOS** (Adaptive Financial Experience Infrastructure), adapting the Paytm-inspired *"Digital Revolution"* consumer payments system across FinOS's 5 adaptive personas (`Teenager`, `Student`, `Professional`, `Parent`, `Business`), Stage 2 Financial Intelligence modules, and the 5-step simulated UPI payment flow.
>
> **Demo Boundary:** All balances, UPI handles (`@mock`, `@mockbank`, `@mockupi`), QR codes, and receipts are local/demo simulations only.

---

## 1. Brand Vision & Design Philosophy
- **Core Concept:** *"The Digital Revolution"* — bridges institutional financial trust with modern, high-speed digital payments and adaptive financial intelligence.
- **Universal Legibility & Zero Learning Curve:** Designed for immediate clarity across every age and role—from a teenager checking a guardian spending cap, to a student splitting hostel bills, to a kirana merchant reconciling QR collections and 13-week cash flow.
- **The Dual-Blue Identity:**
  - **Midnight Blue (`#002e6e`)** anchors institutional authority, top hero headers, trust banners, and primary dock actions.
  - **Process Cyan (`#00b9f1`)** drives action, primary CTAs, QR scan targeting rings, active indicators, and forward momentum.
  - **Crimson (`#ec184a`)** injects urgency strictly for cashback/hot micro-badges, budget breach alerts, and failed/blocked indicators—never standard navigation buttons.
  - **Success Emerald (`#00b976`)** confirms settled payments, incoming credits (`+₹`), and healthy cash-flow buffers.
- **Super App Density Without Clutter:** Organizes adaptive utilities, quick actions, and live intelligence into strict `4xN` icon grids, `16px` rounded containers, and crisp `1px` hairline borders (`#edeff0` in Light Mode / `#262626` in Dark Mode) instead of heavy drop shadows.
- **One-Tap Utility:** High-frequency actions (**Scan & Pay**, **Pay Contacts / Split**, **Check Balance / Insights**, **History**) stay pinned above the fold in the overlapping hero strip and the sticky 5-slot bottom navigation bar.

---

## 2. Design Tokens (CSS Custom Properties)

### 2.1 Color Palette

#### Light Mode (Primary Experience — Default)

| Token | Hex | Role & Usage Rules |
| :--- | :--- | :--- |
| `--bg-canvas` | `#ffffff` | Primary screen canvas inside the app shell; keeps service icons crisp |
| `--bg-surface-subtle` | `#f5f8fa` | Desktop outer backdrop, grouped section wash, input backgrounds, sticky bars |
| `--bg-card` | `#ffffff` | Elevated cards, `4xN` service containers, wallet strips, modals, bottom sheets |
| `--text-primary` | `#000000` | High-contrast headings, `₹` hero amounts, primary labels |
| `--text-muted` | `#757575` | Timestamps, UPI IDs, helper copy, inactive tab labels |
| `--border-default` | `#edeff0` | `1px` hairline card outlines, list dividers, input strokes |
| `--brand-primary` | `#00b9f1` | **Process Cyan** — primary buttons, active indicators, QR scan ring |
| `--brand-primary-hover` | `#009fd1` | Hover/pressed state for primary cyan CTAs |
| `--brand-tint` | `#e5f8fe` | Soft cyan fill for active chips, icon backing tiles, selected states |
| `--brand-accent` | `#002e6e` | **Dark Midnight Blue** — top hero headers, brand wordmarks, trust banners |
| `--brand-secondary` | `#ec184a` | **Crimson** — `HOT`, `CASHBACK`, `NEW`, `LIVE` micro-badges, urgent/blocked alerts |
| `--semantic-success` | `#00b976` | Payment confirmed checkmarks, settled status, credit `+₹` indicators |
| `--semantic-warning` | `#f59e0b` | Pending bank server status, processing states, caution preflight checks |

#### Dark Mode (Optional Toggle via Header)

| Token | Hex | Role & Usage Rules |
| :--- | :--- | :--- |
| `--bg-canvas` | `#0a0a0a` | True dark screen canvas |
| `--bg-card` | `#121212` | Service grid containers, transaction rows, modals |
| `--bg-surface-elevated` | `#1c1c1c` | Pressed states, search bars, bottom sheets, quick-amount chips |
| `--text-primary` | `#f5f5f5` | Primary headings, balances, active labels |
| `--text-muted` | `#a1a1a1` | Subtitles, timestamps, inactive icons |
| `--border-default` | `#262626` | Subtle `1px` card borders and dividers |
| `--brand-accent` | `#00b9f1` | **Process Cyan** — elevated to primary interactive accent in dark mode |
| `--brand-navy-surface` | `#081b3a` | Deepened Midnight Blue for dark-mode hero headers |

### 2.2 Typography (`Inter`)
- **Primary Font Stack:** `'Inter', system-ui, -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif`
- **Monospace Stack (IDs & UTRs):** `'JetBrains Mono', ui-monospace, SFMono-Regular, Menlo, monospace`
- **Numeric Rule:** Enforce `font-variant-numeric: tabular-nums` on every `₹` amount, balance, percentage, countdown, phone number, and UPI/UTR reference.

| Role | Size | Line Height | Weight | Tracking | Usage |
| :--- | :--- | :--- | :--- | :--- | :--- |
| **Hero Amount** | `32px` | `1.2` (`38px`) | `700` | `-0.02em` | Payment input amount, Wallet/Account balance, Receipt total |
| **Screen Title** | `20px` | `1.3` (`26px`) | `700` | `-0.01em` | Top app bar title, Success screen headline |
| **Section Header** | `16px` | `1.35` (`22px`) | `700` | `-0.01em` | Card titles (*"Money Transfers"*, *"Recharge & Bill Payments"*) |
| **Body / Action** | `14px` | `1.4` (`20px`) | `500 / 600` | `0` | Button labels, transaction names, form inputs |
| **Caption / Meta** | `12px` | `1.35` (`16px`) | `400 / 500` | `0` | Transaction date/time, bank account last 4 digits |
| **Grid Tile Label** | `11px` | `1.25` (`14px`) | `600` | `0` | Centered icon labels in `4xN` grids (max 2 lines, clamped) |
| **Micro Badge** | `9px` | `1.1` (`10px`) | `700` | `0.04em` | Uppercase pill tags (`CASHBACK`, `FREE`, `ZERO FEE`, `LIVE`) |

### 2.3 Spacing, Layout & Radii
- **Base Unit:** `4px` (`4, 8, 12, 16, 20, 24, 32px`)
- **Screen Padding:** `16px` horizontal (`1rem`), `12px` vertical gap between stacked cards (`0.75rem`).
- **Max Container Width (Web/Desktop):** `440px–480px` centered mobile-first shell on `#f5f8fa` desktop backdrop (full-bleed `100dvh` on mobile `< 640px`).
- **Border Radii:**
  - `--radius-default`: `4px` — micro-badges, promo tags, compact checkboxes
  - `--radius-md`: `8px` — primary CTA buttons, text inputs, amount quick-chips
  - `--radius-lg`: `16px` — `4xN` service grid cards, promo banners, wallet cards, bottom sheets
  - `--radius-full`: `9999px` — contact avatars, transaction bubbles, search pills, floating Scan QR dock button
- **Elevation & Borders:**
  - Rely on crisp `1px solid var(--border-default)` borders rather than heavy drop shadows.
  - Floating bottom **Scan Any QR** button uses `0 8px 20px rgba(0, 46, 110, 0.22)` with a `3px solid var(--bg-canvas)` outer ring.

---

## 3. Core Component Specifications

### 3.1 Top Hero & Quick-Transfer Header
- **Structure:** Full-bleed Midnight Blue (`#002e6e` in Light Mode / `#081b3a` in Dark Mode) top block transitioning cleanly into overlapping white/card surfaces below (`-20px` negative top margin on the Hero 4-Action Card).
- **Top Row:**
  - Left: User profile avatar (`36px`, `9999px` radius) with mini QR badge + Mode Title (`Teen mode`, `Student mode`, etc.) + copyable UPI ID pill (`user@mock` with copy icon).
  - Right: Theme toggle (Light/Dark), AI Assistant / Context Inspector trigger, Mute toggle, and Security/Notifications button (with Crimson `#ec184a` dot when alerts/approvals are active).
- **Hero Balance & 4-Action Strip:**
  - Live `₹` balance in `32px` bold `tabular-nums`, persona eyebrow, and quick **Scan & Pay** trigger.
  - Overlapping card (`16px` radius, `1px solid var(--border-default)`) containing the 4 ranked persona quick actions (`Scan & Pay`, `To Mobile / Split`, `Goals / Budgets`, `Balance & History`) in `48px` `#e5f8fe` / `#00b9f1` containers.

### 3.2 FinOS Wallet & UPI Lite Strip
- **Container:** Horizontal card (`16px` radius, `1px solid var(--border-default)`, subtle `#e5f8fe` → `#ffffff` gradient in Light Mode).
- **Left:** Wallet/UPI Lite icon + persona vault label + live balance (`₹` in `16px` bold `tabular-nums`).
- **Right:** Compact `+ Receive / Add` pill button (`height: 32px`, `padding: 0 12px`, `border-radius: 9999px`, `background: #00b9f1`, `color: #ffffff`, `12px` bold) opening the simulated Receive Money QR modal.

### 3.3 Promo & Intelligence Banner Carousel
- **Dimensions:** `112px–126px` height, `16px` radius, `1px solid var(--border-default)`.
- **Content:** Rotates FinOS's contextual insights, Stage 2 cash-flow forecast alerts, and persona-specific tips (clicking jumps straight to the Insights & Forecast tab or AI Assistant).
- **Pagination:** Bottom-centered pill dots (`6px` inactive `#d0d5dd`, `16px × 6px` active `#00b9f1`).

### 3.4 Signature `4xN` Service Grid Cards
- **Container:** `background: var(--bg-card)`, `border: 1px solid var(--border-default)`, `border-radius: 16px`, `padding: 16px`.
- **Header Row:** Left-aligned `16px` bold Section Title; right-aligned *"View All >"* or *"Priorities >"* link in `#00b9f1` (`12px`, `600`).
- **Grid Layout:** `grid-template-columns: repeat(4, 1fr)`, `row-gap: 16px`, `column-gap: 8px`.
- **Tile Anatomy:**
  - Icon container: `44px × 44px` (`12px` radius with `#e5f8fe` tint or crisp category tint) housing vibrant service icons.
  - Optional top-right micro-badge (`#ec184a` background, `#ffffff` text, `9px` bold, `4px` radius, positioned `-6px` top).
  - Label: `11px` (`600`), `var(--text-primary)`, centered, max 2 lines (`line-clamp-2`).

### 3.5 Transaction Bubbles (People & Recent Billers)
- **Layout:** Horizontal scrollable row (`gap: 14px`) inside a `16px` card.
- **Item Anatomy:** `52px × 52px` circular avatar (`9999px`) with `1px solid var(--border-default)` ring, optional small payment-source sub-badge (`16px`) at bottom-right, and `11px` single-line truncated name below. Clicking initiates a quick simulated payment or opens the merchant directly.

### 3.6 Primary, Secondary & Chip Buttons
- **Primary CTA:** `height: 48px`, `border-radius: 8px`, `background: #00b9f1`, `color: #ffffff`, `font-size: 15px`, `font-weight: 700`, smooth hover `#009fd1`, tactile press `scale(0.98)`.
- **Trust / Secondary CTA:** `height: 48px`, `border-radius: 8px`, `background: #002e6e`, `color: #ffffff`, `font-size: 15px`, `font-weight: 700`.
- **Outlined / Ghost Quick Chip:** `height: 36px`, `border-radius: 8px`, `border: 1px solid var(--border-default)`, `background: var(--bg-card)`, `color: var(--text-primary)`, `13px` `600` (used for `+₹100`, `+₹500`, `+₹1000`, etc.).

### 3.7 Payment Confirmation & "Success Fireworks" Screen
- **Header Card:** Dual-blue badge (`#002e6e` + `#00b9f1`), animated concentric pulse + celebratory confetti particles in `#00b9f1`, `#002e6e`, `#ec184a`, and `#00b976`.
- **Hero Figure:** Large `32px` bold `tabular-nums` amount (`₹500`) with `#00b976` verified checkmark badge, recipient name, UPI ID, and timestamp.
- **Action Footer:** Side-by-side `8px`-radius buttons (*"Done"* / *"History"* outlined, *"Pay Again"* in `#00b9f1`) plus a cashback/reward insight strip below.

---

## 4. FinOS Screen Blueprints
1. **Unified Onboarding (`OnboardingScreen`):**
   - Midnight Blue (`#002e6e`) trust header with `F` FinOS mark, full name, occupation, immutable Age Group (`Above 18` Full Access vs `Below 18` Parental Guarded), optional Business Name, `Enter FinOS` (`#00b9f1`), and `Quick Demo Sign-In`.
2. **Super App Home Screen (`home` tab):**
   - Midnight Blue (`#002e6e`) hero header with profile/QR avatar, copyable UPI ID pill, Light/Dark theme switch, sound/stand controls, and live balance
   - Overlapping 4-action quick transfer card (`-20px` negative margin)
   - FinOS Wallet & UPI Lite strip (`+ Add Money` / Receive QR pill)
   - Horizontal Promo & Intelligence Banner Carousel (`16px` radius)
   - *Utilities & Shortcuts* `4xN` grid card (adaptive persona modules)
   - *People & Billers* circular bubble strip
   - Adaptive Persona Modules stack & Recent Activity passbook preview
   - Horizontally scrollable bottom nav bar (`Home`, `Personal`, floating `Scan QR` in `#002e6e` + `#00b9f1` ring, `Family`, `Business`, `Invest`, `User`) with visibility controlled in `ProfilePage`.
3. **Spaces (`Personal`, `Savings`, `Investments`, `Neo4j Family Graph`, `Neo4j Business Graph`):**
   - Midnight Blue subpage header with back button & Neo4j graph badge (`Neo4j`), crisp `16px` light/dark cards, interactive SVG relationship graphs styled in `#002e6e` / `#00b9f1` / `#00b976` / `#f59e0b`, and `SpaceInsightsAndHistory` with inline Space vs. Total History toggle.
4. **Insights & Forecast Tab (`insights` tab):**
   - Stage 2 `ForecastTimelineCard` (7/30/90-day & 13-week projection + What-If Simulator), `FinancialAlertsSection`, AI Assistant trigger, Context Engine Inspector, and full adaptive module cards.
5. **User / Profile & Governance Tab (`profile` tab):**
   - Immutable Account Age Tier (`Below 18` vs `18 & Above`), Parental Lock status, Bottom Navigation Spaces toggles, Custom Goals, Feature Pinning, and quick demo persona links (`/ramesh`, `/ashok`, `/vikram`, `/velraj`).
6. **5-Step Simulated UPI Flow:**
   - **Scan (`QRScanner`):** Dark camera viewfinder (`#06142e`) with `#00b9f1` animated corner scan brackets + `RealQrCode` fallback + 2 clear actions: `Mock QR` (`#00b9f1`) and `Upload QR` (outlined).
   - **Amount (`AmountPage`):** Verified merchant header, centered `₹` display, quick-amount chips, note input, Payment Check preflight cards, custom in-app numeric keypad, `UPI App (Real)` / `Demo PIN (1234)` rail toggle, and bank selector.
   - **PIN (`PinPage`):** Masked 4-digit keypad (`1234` demo PIN) with bank indicator and tactile key feedback.
   - **Processing (`ProcessingPage`):** Dual-blue orbital progress ring with 3-step deterministic transition.
   - **Success (`PaymentSuccess`):** Dual-blue hero confirmation band (`#002e6e` → `#0077b6`) with `#00b976` checkmark + confetti, `16px` receipt card, inline **Split This Expense** panel (`2–5 people`), and `Done` / `Split` / `Pay Again` / `History` buttons.

---

## 5. Do's and Don'ts for Implementation
- **DO** pair `#002e6e` (Midnight Blue) for headers/trust anchors with `#00b9f1` (Process Cyan) for interactive CTAs.
- **DO** use vibrant, clear icons inside `4xN` service grids so utilities and modules are scannable in milliseconds.
- **DO** enforce `font-variant-numeric: tabular-nums` on every financial figure, balance, UTR, and countdown.
- **DO** include visible `:focus-visible` rings (`#00b9f1`), smooth transitions (`200ms`), and tactile `:active` press states (`scale(0.98)`).
- **DON'T** use `#ec184a` (Crimson) for standard buttons—reserve it strictly for cashback/hot micro-badges and error/blocking alerts.
- **DON'T** exceed 4 columns in mobile service grids or wrap tile labels past 2 lines.
- **DON'T** use heavy gray drop shadows on cards; keep surfaces crisp with `1px solid var(--border-default)` borders.
- **DON'T** break FinOS domain invariants: integer-paise math, immutable `Below 18` / `18+` age governance, or SSR compatibility across `/`, `/teen`, `/student`, `/pro`, `/parent`, and `/business`.
