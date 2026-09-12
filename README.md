# Mock UPI Payment Simulation 🚀

A complete, responsive, and modern **Mock UPI Payment Simulation** web application built with **React.js** and **Vite** for college projects and UI/UX viva demonstrations.

> [!IMPORTANT]
> **Educational Demo Disclaimer**
> This application is strictly an educational UI/UX mock simulation. It **does NOT connect to real banks, UPI networks, or real payment gateways**. No real money is transferred.

---

## 📱 Features

- **5-Step Complete Payment Flow**:
  1. **QR Scanner Page**: Camera viewfinder animation, preset demo merchants, custom QR generator, and "Use Demo QR" button.
  2. **Amount Entry Page**: Receiver card, ₹ currency input with quick-add chips (+₹100, +₹500, etc.), optional note, balance preview, and input validation.
  3. **Demo PIN Screen**: 4-digit masked PIN input, dedicated on-screen numeric keypad, physical keyboard listener, error shake animation, and `1234` demo PIN helper.
  4. **Simulated Processing**: Orbital multi-ring loader with realistic 3-stage status progression.
  5. **Success & Receipt Screen**: Animated checkmark, Web Audio API success chime, celebratory confetti, and itemized transaction receipt (Txn ID, UTR, timestamp).
- **Interactive Device Framing**: Toggle between a smartphone bezel frame (with Dynamic Island) and fullscreen responsive view.
- **Audio Synthesizer**: Pure Web Audio API sounds for keypad clicks, scanner beeps, and success chime without external audio assets.
- **Demo Wallet Tracker & History**: Logged mock transactions with reset balance option.

---

## 🛠️ Tech Stack

- **React 18**
- **Vite**
- **Lucide React** (Icons)
- **Canvas Confetti**
- **Web Audio API**
- **CSS3** (Responsive design, glassmorphism, animations)

---

## 🚀 Getting Started

### Prerequisites
- Node.js (v18 or above recommended)
- npm

### Installation
```bash
# Clone the repository
git clone https://github.com/VELU2616/G-Pay.git

# Navigate into project directory
cd G-Pay

# Install dependencies
npm install

# Start the local development server
npm run dev
```

Open [http://localhost:5173/](http://localhost:5173/) in your browser to view the application.

---

## 🔒 Security & Demo Notice
- The default demo PIN is `1234`.
- Transaction IDs (`TXN-MOCK-...`) and UTR reference numbers are generated locally for simulation.
