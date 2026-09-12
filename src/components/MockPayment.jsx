import React, { useState, useEffect } from 'react';
import QRScanner from './QRScanner';
import AmountPage from './AmountPage';
import PinPage from './PinPage';
import ProcessingPage from './ProcessingPage';
import PaymentSuccess from './PaymentSuccess';
import TransactionHistoryModal from './TransactionHistoryModal';
import { 
  DEMO_MERCHANTS, 
  DEMO_USER, 
  generateDemoTxnId, 
  generateDemoUtr, 
  getFormattedDateTime 
} from '../utils/mockData';
import { soundFx } from '../utils/audio';
import { 
  Smartphone, 
  Maximize2, 
  Volume2, 
  VolumeX, 
  History, 
  RefreshCcw, 
  ShieldCheck, 
  CreditCard,
  Sparkles
} from 'lucide-react';

export default function MockPayment() {
  // Navigation Flow States: 'scan' | 'amount' | 'pin' | 'processing' | 'success'
  const [currentStep, setCurrentStep] = useState('scan');
  
  // Active Selected Merchant
  const [selectedMerchant, setSelectedMerchant] = useState(null);

  // Current In-flight Payment Data
  const [paymentData, setPaymentData] = useState({
    amount: 0,
    note: ''
  });

  // Completed Transaction Record
  const [lastTransaction, setLastTransaction] = useState(null);

  // User State
  const [userBalance, setUserBalance] = useState(() => {
    const saved = localStorage.getItem('demo_mock_balance');
    return saved ? parseFloat(saved) : DEMO_USER.initialBalance;
  });

  // Transaction History State
  const [transactions, setTransactions] = useState(() => {
    const saved = localStorage.getItem('demo_mock_transactions');
    if (saved) {
      try { return JSON.parse(saved); } catch (e) {}
    }
    return [
      {
        txnId: 'TXN-MOCK-910283748291',
        utr: '628994827104',
        amount: 250,
        merchant: DEMO_MERCHANTS[1], // Cafeteria
        timestamp: 'Today, 01:15 PM',
        note: 'Mock snacks'
      }
    ];
  });

  // UI Presentation Controls
  const [isPhoneFrame, setIsPhoneFrame] = useState(true);
  const [isMuted, setIsMuted] = useState(false);
  const [isHistoryOpen, setIsHistoryOpen] = useState(false);

  // Save balance to local storage
  useEffect(() => {
    localStorage.setItem('demo_mock_balance', userBalance.toString());
  }, [userBalance]);

  // Save transactions to local storage
  useEffect(() => {
    localStorage.setItem('demo_mock_transactions', JSON.stringify(transactions));
  }, [transactions]);

  // Handle Mute
  const toggleMute = () => {
    const next = !isMuted;
    setIsMuted(next);
    soundFx.setMuted(next);
  };

  // 1. Select Merchant from Scanner or Preset
  const handleSelectMerchant = (merchant) => {
    setSelectedMerchant(merchant);
    setCurrentStep('amount');
  };

  // One-click quick demo for Catering Events
  const handleQuickDemo = () => {
    soundFx.playScanBeep();
    setSelectedMerchant(DEMO_MERCHANTS[0]); // Catering Events Demo
    setCurrentStep('amount');
  };

  // 2. Amount entered & validated -> Move to PIN
  const handleAmountProceed = ({ amount, note }) => {
    setPaymentData({
      amount,
      note
    });
    setCurrentStep('pin');
  };

  // 3. PIN entered successfully -> Move to Processing
  const handlePinSuccess = () => {
    setCurrentStep('processing');
  };

  // 4. Processing completed -> Finalize transaction & show Success
  const handleProcessingComplete = () => {
    const newTxn = {
      txnId: generateDemoTxnId(),
      utr: generateDemoUtr(),
      amount: paymentData.amount,
      merchant: selectedMerchant,
      note: paymentData.note,
      timestamp: getFormattedDateTime(new Date())
    };

    // Deduct mock balance
    setUserBalance(prev => Math.max(0, prev - paymentData.amount));

    // Append to transactions history
    setTransactions(prev => [newTxn, ...prev]);

    setLastTransaction(newTxn);
    setCurrentStep('success');
  };

  // Reset to initial scan screen
  const handleResetToStart = () => {
    setSelectedMerchant(null);
    setPaymentData({ amount: 0, note: '' });
    setCurrentStep('scan');
  };

  // Reset demo wallet balance to ₹25,000
  const handleResetBalance = () => {
    setUserBalance(DEMO_USER.initialBalance);
  };

  // Clear transaction history
  const handleClearHistory = () => {
    setTransactions([]);
  };

  return (
    <div className="app-viewport">
      {/* Top Application Bar for Presentation Controls */}
      <header className="presentation-header">
        <div className="brand-badge">
          <div className="brand-dot"></div>
          <span className="brand-name">Mock UPI Simulator</span>
          <span className="project-badge">College Project</span>
        </div>

        <div className="header-controls">
          <button 
            className="ctrl-btn"
            onClick={() => setIsHistoryOpen(true)}
            title="View Demo Transactions"
          >
            <History size={16} />
            <span className="btn-text">History ({transactions.length})</span>
          </button>

          <button 
            className="ctrl-btn"
            onClick={toggleMute}
            title={isMuted ? 'Unmute Sounds' : 'Mute Sounds'}
          >
            {isMuted ? <VolumeX size={16} /> : <Volume2 size={16} />}
          </button>

          <button 
            className="ctrl-btn hide-on-mobile"
            onClick={() => setIsPhoneFrame(!isPhoneFrame)}
            title="Toggle Device Frame"
          >
            {isPhoneFrame ? <Maximize2 size={16} /> : <Smartphone size={16} />}
            <span className="btn-text">{isPhoneFrame ? 'Expand' : 'Phone Frame'}</span>
          </button>
        </div>
      </header>

      {/* Main Content Area: Phone Bezel or Fluid View */}
      <main className="main-content-layout">
        <div className={`device-container ${isPhoneFrame ? 'phone-frame-mode' : 'fluid-frame-mode'}`}>
          {isPhoneFrame && (
            <div className="phone-notch-bar">
              <span className="phone-time">09:41</span>
              <div className="phone-dynamic-island">
                <div className="island-camera"></div>
              </div>
              <div className="phone-status-icons">
                <span className="status-wifi">5G</span>
                <span className="status-battery">100%</span>
              </div>
            </div>
          )}

          <div className="phone-screen-content">
            {/* Step 1: QR Scan Page */}
            {currentStep === 'scan' && (
              <QRScanner 
                onSelectMerchant={handleSelectMerchant}
                onQuickDemo={handleQuickDemo}
              />
            )}

            {/* Step 2: Amount Entry Page */}
            {currentStep === 'amount' && selectedMerchant && (
              <AmountPage 
                merchant={selectedMerchant}
                userBalance={userBalance}
                onBack={handleResetToStart}
                onProceed={handleAmountProceed}
              />
            )}

            {/* Step 3: PIN Verification Page */}
            {currentStep === 'pin' && selectedMerchant && (
              <PinPage 
                paymentData={{
                  merchant: selectedMerchant,
                  amount: paymentData.amount
                }}
                onBack={() => setCurrentStep('amount')}
                onSuccess={handlePinSuccess}
              />
            )}

            {/* Step 4: Simulated Processing Page */}
            {currentStep === 'processing' && selectedMerchant && (
              <ProcessingPage 
                paymentData={{
                  merchant: selectedMerchant,
                  amount: paymentData.amount
                }}
                onComplete={handleProcessingComplete}
              />
            )}

            {/* Step 5: Success & Receipt Page */}
            {currentStep === 'success' && lastTransaction && (
              <PaymentSuccess 
                transaction={lastTransaction}
                onDone={handleResetToStart}
                onNewPayment={handleResetToStart}
                onOpenHistory={() => setIsHistoryOpen(true)}
              />
            )}
          </div>

          {isPhoneFrame && (
            <div className="phone-home-indicator-bar">
              <div className="home-bar-pill"></div>
            </div>
          )}
        </div>
      </main>

      {/* Transaction History Drawer / Modal */}
      <TransactionHistoryModal 
        isOpen={isHistoryOpen}
        onClose={() => setIsHistoryOpen(false)}
        transactions={transactions}
        onClearHistory={handleClearHistory}
        onResetBalance={handleResetBalance}
        currentBalance={userBalance}
      />
    </div>
  );
}
