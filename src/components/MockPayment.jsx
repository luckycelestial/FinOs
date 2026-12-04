import React, { useState, useEffect, useCallback } from 'react';
import {
  Volume2,
  VolumeX,
  ShieldCheck,
  Home,
  ScanLine,
  Sparkles,
  Receipt,
  QrCode,
  CheckCircle2,
  RotateCw
} from 'lucide-react';
import {
  PERSONA_ORDER,
  PERSONA_CONFIGS,
  getPersonaConfig
} from '../config/personaEngine';
import {
  generateDemoTxnId,
  generateDemoUtr,
  getFormattedDateTime,
  formatINR
} from '../utils/mockData';
import { soundFx } from '../utils/audio';

import PersonaSwitcher from './PersonaSwitcher';
import PersonaDashboard from './PersonaDashboard';
import ReceiveMoneyModal from './ReceiveMoneyModal';
import SecurityControlsModal from './SecurityControlsModal';
import QRScanner from './QRScanner';
import AmountPage from './AmountPage';
import PinPage from './PinPage';
import ProcessingPage from './ProcessingPage';
import PaymentSuccess from './PaymentSuccess';
import TransactionHistoryModal from './TransactionHistoryModal';

const STORAGE_KEY_LEDGERS = 'finos_persona_ledgers_v1';
const STORAGE_KEY_PERSONA = 'finos_active_persona_v1';

function buildInitialLedgers() {
  const map = {};
  PERSONA_ORDER.forEach((id) => {
    const cfg = PERSONA_CONFIGS[id];
    map[id] = {
      balance: cfg.profile.initialBalance,
      transactions: cfg.initialTransactions.map((t) => ({ ...t, idSeeded: true })),
      moduleState: {
        goalBoosts: {},
        settledSplits: {},
        collectedInvoices: {},
        approvalStatuses: {},
        teenExtraRequests: []
      }
    };
  });
  return map;
}

export default function MockPayment() {
  const [activePersonaId, setActivePersonaId] = useState(() => {
    const saved = localStorage.getItem(STORAGE_KEY_PERSONA);
    return saved && PERSONA_CONFIGS[saved] ? saved : 'student';
  });

  const [ledgers, setLedgers] = useState(() => {
    const saved = localStorage.getItem(STORAGE_KEY_LEDGERS);
    if (saved) {
      try {
        const parsed = JSON.parse(saved);
        const defaults = buildInitialLedgers();
        // Ensure all 5 personas exist even if storage was partial
        PERSONA_ORDER.forEach((id) => {
          if (!parsed[id]) parsed[id] = defaults[id];
        });
        return parsed;
      } catch (e) {
        // fallback to defaults
      }
    }
    return buildInitialLedgers();
  });

  // Navigation & Flow States
  // paymentStep: 'idle' | 'scan' | 'amount' | 'pin' | 'processing' | 'success'
  const [paymentStep, setPaymentStep] = useState('idle');
  const [navTab, setNavTab] = useState('home'); // 'home' | 'insights'
  const [highlightedModuleId, setHighlightedModuleId] = useState(null);

  // Active Payment Context
  const [selectedMerchant, setSelectedMerchant] = useState(null);
  const [pendingActionMeta, setPendingActionMeta] = useState(null);
  const [paymentData, setPaymentData] = useState({ amount: 0, note: '' });
  const [lastTransaction, setLastTransaction] = useState(null);

  // Presentation & Modal Controls
  const [isMuted, setIsMuted] = useState(false);
  const [isFlipped, setIsFlipped] = useState(() => localStorage.getItem('finos_upside_down') === '1');
  const [isHistoryOpen, setIsHistoryOpen] = useState(false);
  const [isReceiveOpen, setIsReceiveOpen] = useState(false);
  const [isSecurityOpen, setIsSecurityOpen] = useState(false);
  const [toastMsg, setToastMsg] = useState(null);

  const personaConfig = getPersonaConfig(activePersonaId);
  const activeLedger = ledgers[activePersonaId] || buildInitialLedgers()[activePersonaId];

  // Persist active persona & ledgers
  useEffect(() => {
    localStorage.setItem(STORAGE_KEY_PERSONA, activePersonaId);
  }, [activePersonaId]);

  useEffect(() => {
    localStorage.setItem(STORAGE_KEY_LEDGERS, JSON.stringify(ledgers));
  }, [ledgers]);

  useEffect(() => {
    localStorage.setItem('finos_upside_down', isFlipped ? '1' : '0');
  }, [isFlipped]);

  const showToast = useCallback((msg) => {
    setToastMsg(msg);
    setTimeout(() => {
      setToastMsg((curr) => (curr === msg ? null : curr));
    }, 2800);
  }, []);

  const toggleMute = () => {
    const next = !isMuted;
    setIsMuted(next);
    soundFx.setMuted(next);
  };

  const toggleFlip = () => {
    soundFx.playKeypadClick();
    setIsFlipped((prev) => !prev);
  };

  // Switch active persona cleanly
  const handleSelectPersona = (nextId) => {
    if (!PERSONA_CONFIGS[nextId]) return;
    soundFx.playKeypadClick();
    setActivePersonaId(nextId);
    setPaymentStep('idle');
    setNavTab('home');
    setSelectedMerchant(null);
    setPendingActionMeta(null);
    setHighlightedModuleId(null);
  };

  // Start QR Scanner flow
  const handleStartScan = () => {
    soundFx.playKeypadClick();
    setSelectedMerchant(null);
    setPendingActionMeta(null);
    setPaymentStep('scan');
  };

  // Quick Demo QR from scanner
  const handleQuickDemo = (merchant) => {
    soundFx.playScanBeep();
    setSelectedMerchant(merchant || personaConfig.merchants[0]);
    setPendingActionMeta(null);
    setPaymentStep('amount');
  };

  // Select Merchant from scanner/presets
  const handleSelectMerchant = (merchant) => {
    setSelectedMerchant(merchant);
    setPendingActionMeta(null);
    setPaymentStep('amount');
  };

  // Trigger simulated UPI payment directly from a persona module (Split Bill, EMI, Rent, Bill, Supplier)
  const handleTriggerModulePayment = (item) => {
    soundFx.playScanBeep();
    setSelectedMerchant({
      id: item.id || `mod_${Date.now()}`,
      name: item.name,
      upiId: item.upiId,
      category: item.category || 'UPI Payment',
      verified: true,
      avatarBg: item.avatarBg || personaConfig.theme.heroGradient,
      initial: item.initial || item.name.charAt(0),
      defaultAmount: item.amount,
      note: item.note || ''
    });
    setPendingActionMeta(item.splitId ? { splitId: item.splitId } : null);
    setPaymentStep('amount');
  };

  // Preserved Step 2 -> Step 3
  const handleAmountProceed = ({ amount, note }) => {
    setPaymentData({ amount, note });
    setPaymentStep('pin');
  };

  // Preserved Step 3 -> Step 4
  const handlePinSuccess = () => {
    setPaymentStep('processing');
  };

  // Preserved Step 4 -> Step 5 (Finalizes simulated balance & transaction log)
  const handleProcessingComplete = useCallback(() => {
    const newTxn = {
      txnId: generateDemoTxnId(),
      utr: generateDemoUtr(),
      amount: paymentData.amount,
      type: 'debit',
      category: selectedMerchant?.category || 'UPI Transfer',
      merchant: selectedMerchant,
      note: paymentData.note,
      timestamp: getFormattedDateTime(new Date()),
      simulated: true
    };

    setLedgers((prev) => {
      const current = prev[activePersonaId];
      const nextModuleState = { ...current.moduleState };
      if (pendingActionMeta?.splitId) {
        nextModuleState.settledSplits = {
          ...nextModuleState.settledSplits,
          [pendingActionMeta.splitId]: true
        };
      }
      return {
        ...prev,
        [activePersonaId]: {
          ...current,
          balance: Math.max(0, current.balance - paymentData.amount),
          transactions: [newTxn, ...current.transactions],
          moduleState: nextModuleState
        }
      };
    });

    setLastTransaction(newTxn);
    setPendingActionMeta(null);
    setPaymentStep('success');
  }, [activePersonaId, paymentData, pendingActionMeta, selectedMerchant]);

  const handleBackToHome = () => {
    setSelectedMerchant(null);
    setPendingActionMeta(null);
    setPaymentData({ amount: 0, note: '' });
    setPaymentStep('idle');
    setNavTab('home');
  };

  // Handle Quick Actions from the Persona 2x2 Grid
  const handleQuickAction = (action) => {
    soundFx.playKeypadClick();
    if (action.actionType === 'scan') {
      handleStartScan();
      return;
    }
    if (action.actionType === 'receive') {
      setIsReceiveOpen(true);
      return;
    }
    if (action.actionType === 'module' && action.targetModuleId) {
      setNavTab('home');
      setHighlightedModuleId(action.targetModuleId);
      setTimeout(() => {
        const el = document.getElementById(`finos-module-${action.targetModuleId}`);
        if (el) el.scrollIntoView({ behavior: 'smooth', block: 'center' });
      }, 60);
      setTimeout(() => setHighlightedModuleId(null), 1800);
    }
  };

  // Interactive Persona Module Handlers (All Local Simulated)
  const handleBoostGoal = (goal) => {
    if (activeLedger.balance < goal.boostAmount) return;
    soundFx.playSuccessChime();
    const boostTxn = {
      txnId: generateDemoTxnId(),
      utr: generateDemoUtr(),
      amount: goal.boostAmount,
      type: 'debit',
      category: 'Savings Goal',
      merchant: {
        id: `goal_${goal.id}`,
        name: `Savings Vault: ${goal.title}`,
        upiId: 'goals.vault@mockbank',
        avatarBg: personaConfig.theme.heroGradient,
        initial: 'G'
      },
      timestamp: getFormattedDateTime(new Date()),
      note: 'Goal boost',
      simulated: true
    };

    setLedgers((prev) => {
      const curr = prev[activePersonaId];
      const prevBoosts = curr.moduleState.goalBoosts || {};
      return {
        ...prev,
        [activePersonaId]: {
          ...curr,
          balance: Math.max(0, curr.balance - goal.boostAmount),
          transactions: [boostTxn, ...curr.transactions],
          moduleState: {
            ...curr.moduleState,
            goalBoosts: {
              ...prevBoosts,
              [goal.id]: (prevBoosts[goal.id] || 0) + goal.boostAmount
            }
          }
        }
      };
    });
    showToast(`Boosted "${goal.title}" by ₹${goal.boostAmount}`);
  };

  const handleResolveApproval = (req, decision) => {
    soundFx.playKeypadClick();
    // Sync approval status across Parent and Teenager personas for unified demo experience
    setLedgers((prev) => {
      const parentCurr = prev.parent;
      const teenCurr = prev.teenager;
      const parentStatuses = { ...(parentCurr.moduleState.approvalStatuses || {}), [req.id]: decision };
      const teenMappedId = req.id === 'cap_art' ? 'req_art' : req.id;
      const teenStatuses = { ...(teenCurr.moduleState.approvalStatuses || {}), [teenMappedId]: decision };

      return {
        ...prev,
        parent: {
          ...parentCurr,
          moduleState: { ...parentCurr.moduleState, approvalStatuses: parentStatuses }
        },
        teenager: {
          ...teenCurr,
          moduleState: { ...teenCurr.moduleState, approvalStatuses: teenStatuses }
        }
      };
    });
    showToast(`${req.item} ${decision}`);
  };

  const handleRequestApproval = (item, amount) => {
    soundFx.playKeypadClick();
    const newReqId = `req_${Date.now()}`;
    setLedgers((prev) => {
      const teenCurr = prev.teenager;
      const existing = teenCurr.moduleState.teenExtraRequests || [];
      return {
        ...prev,
        teenager: {
          ...teenCurr,
          moduleState: {
            ...teenCurr.moduleState,
            teenExtraRequests: [
              {
                id: newReqId,
                item,
                merchant: 'TechGadgets Mock',
                amount,
                status: 'pending',
                requestedAt: 'Just now'
              },
              ...existing
            ]
          }
        }
      };
    });
    showToast('Approval request sent to Parent');
  };

  const handleCollectInvoice = (invoice) => {
    soundFx.playSuccessChime();
    const creditTxn = {
      txnId: generateDemoTxnId(),
      utr: generateDemoUtr(),
      amount: invoice.amount,
      type: 'credit',
      category: 'Invoice Collection',
      merchant: {
        id: invoice.id,
        name: `${invoice.client} (${invoice.id})`,
        upiId: 'client.settlement@mock',
        avatarBg: 'linear-gradient(135deg, #10b981 0%, #059669 100%)',
        initial: invoice.client.charAt(0)
      },
      timestamp: getFormattedDateTime(new Date()),
      note: 'Invoice payment collected',
      simulated: true
    };

    setLedgers((prev) => {
      const curr = prev[activePersonaId];
      return {
        ...prev,
        [activePersonaId]: {
          ...curr,
          balance: curr.balance + invoice.amount,
          transactions: [creditTxn, ...curr.transactions],
          moduleState: {
            ...curr.moduleState,
            collectedInvoices: {
              ...(curr.moduleState.collectedInvoices || {}),
              [invoice.id]: true
            }
          }
        }
      };
    });
    showToast(`Collected ₹${formatINR(invoice.amount)} from ${invoice.client}`);
  };

  const handleSimulateIncoming = (amount) => {
    soundFx.playSuccessChime();
    const creditTxn = {
      txnId: generateDemoTxnId(),
      utr: generateDemoUtr(),
      amount,
      type: 'credit',
      category: 'QR Collection',
      merchant: {
        id: `in_${Date.now()}`,
        name: 'QR Customer',
        upiId: 'customer.demo@mock',
        avatarBg: 'linear-gradient(135deg, #10b981 0%, #059669 100%)',
        initial: 'Q'
      },
      timestamp: getFormattedDateTime(new Date()),
      note: 'Incoming UPI QR payment',
      simulated: true
    };

    setLedgers((prev) => {
      const curr = prev[activePersonaId];
      return {
        ...prev,
        [activePersonaId]: {
          ...curr,
          balance: curr.balance + amount,
          transactions: [creditTxn, ...curr.transactions]
        }
      };
    });
    showToast(`Received +₹${formatINR(amount)}`);
  };

  // Reset handlers
  const handleResetActivePersona = () => {
    const defaults = buildInitialLedgers()[activePersonaId];
    setLedgers((prev) => ({
      ...prev,
      [activePersonaId]: defaults
    }));
    showToast(`Reset ${personaConfig.label} demo funds & modules`);
  };

  const handleClearActiveHistory = () => {
    setLedgers((prev) => ({
      ...prev,
      [activePersonaId]: {
        ...prev[activePersonaId],
        transactions: []
      }
    }));
  };

  const handleResetAllPersonas = () => {
    setLedgers(buildInitialLedgers());
    showToast('All 5 FinOS personas reset to defaults');
  };

  // Dynamic CSS theme variables injected on the viewport root
  const themeStyle = {
    '--persona-accent': personaConfig.theme.accent,
    '--persona-accent-soft': personaConfig.theme.accentSoft,
    '--persona-accent-border': personaConfig.theme.accentBorder,
    '--persona-hero': personaConfig.theme.heroGradient,
    '--persona-glow': personaConfig.theme.glow,
    '--primary': personaConfig.theme.accent,
    '--primary-hover': personaConfig.theme.accentStrong,
    '--primary-glow': personaConfig.theme.glow
  };

  return (
    <div className={`finos-app-viewport ${isFlipped ? 'is-flipped' : ''}`} style={themeStyle}>
      {/* Mode Switcher at Top */}
      <PersonaSwitcher
        activePersonaId={activePersonaId}
        onSelectPersona={handleSelectPersona}
      />

      {/* Main Mobile-First FinOS Viewport */}
      <main className="finos-main-stage">
        <div className="finos-device phone-frame-mode">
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

          {/* Inner FinOS Screen Body */}
          <div className="finos-screen-body">
            {/* Idle State: Adaptive Persona Dashboard */}
            {paymentStep === 'idle' && (
              <>
                <div className="finos-app-header">
                  <div className="finos-mode-title-group">
                    <h1 className="finos-mode-title">{personaConfig.modeTitle}</h1>
                  </div>
                  <div className="finos-app-header-icons">
                    <button
                      type="button"
                      className={`finos-icon-circle-btn ${isFlipped ? 'active' : ''}`}
                      onClick={toggleFlip}
                      aria-pressed={isFlipped}
                      title={isFlipped ? 'Restore Normal Orientation' : 'Flip 180° for Charging Stand'}
                    >
                      <RotateCw size={15} />
                    </button>
                    <button
                      type="button"
                      className="finos-icon-circle-btn"
                      onClick={toggleMute}
                      title={isMuted ? 'Unmute Sounds' : 'Mute Sounds'}
                    >
                      {isMuted ? <VolumeX size={15} /> : <Volume2 size={15} />}
                    </button>
                    <button
                      type="button"
                      className="finos-icon-circle-btn"
                      onClick={() => setIsReceiveOpen(true)}
                      title="Receive QR"
                    >
                      <QrCode size={15} />
                    </button>
                    <button
                      type="button"
                      className="finos-icon-circle-btn"
                      onClick={() => setIsSecurityOpen(true)}
                      title="Security Controls"
                    >
                      <ShieldCheck size={15} />
                    </button>
                  </div>
                </div>

                <PersonaDashboard
                  personaConfig={personaConfig}
                  balance={activeLedger.balance}
                  transactions={activeLedger.transactions}
                  activeTab={navTab}
                  moduleState={activeLedger.moduleState}
                  highlightedModuleId={highlightedModuleId}
                  onQuickAction={handleQuickAction}
                  onTriggerPayment={handleTriggerModulePayment}
                  onBoostGoal={handleBoostGoal}
                  onResolveApproval={handleResolveApproval}
                  onRequestApproval={handleRequestApproval}
                  onCollectInvoice={handleCollectInvoice}
                  onOpenActivity={() => setIsHistoryOpen(true)}
                />
              </>
            )}

            {/* Preserved Step 1: QR Scan Page */}
            {paymentStep === 'scan' && (
              <QRScanner
                merchants={personaConfig.merchants}
                personaLabel={personaConfig.label}
                onBack={handleBackToHome}
                onSelectMerchant={handleSelectMerchant}
                onQuickDemo={handleQuickDemo}
              />
            )}

            {/* Preserved Step 2: Amount Entry & Validation */}
            {paymentStep === 'amount' && selectedMerchant && (
              <AmountPage
                merchant={selectedMerchant}
                userBalance={activeLedger.balance}
                payerProfile={personaConfig.profile}
                onBack={() => setPaymentStep('scan')}
                onProceed={handleAmountProceed}
              />
            )}

            {/* Preserved Step 3: Demo UPI PIN Verification */}
            {paymentStep === 'pin' && selectedMerchant && (
              <PinPage
                paymentData={{
                  merchant: selectedMerchant,
                  amount: paymentData.amount
                }}
                payerProfile={personaConfig.profile}
                onBack={() => setPaymentStep('amount')}
                onSuccess={handlePinSuccess}
              />
            )}

            {/* Preserved Step 4: Simulated Network Processing */}
            {paymentStep === 'processing' && selectedMerchant && (
              <ProcessingPage
                paymentData={{
                  merchant: selectedMerchant,
                  amount: paymentData.amount
                }}
                onComplete={handleProcessingComplete}
              />
            )}

            {/* Preserved Step 5: Simulated Success & Receipt */}
            {paymentStep === 'success' && lastTransaction && (
              <PaymentSuccess
                transaction={lastTransaction}
                payerProfile={personaConfig.profile}
                onDone={handleBackToHome}
                onNewPayment={handleStartScan}
                onOpenHistory={() => setIsHistoryOpen(true)}
              />
            )}
          </div>

          {/* Persistent Mobile Bottom Navigation (visible on dashboard tabs) */}
          {paymentStep === 'idle' && (
            <nav className="finos-bottom-nav" aria-label="Primary app navigation">
              <button
                type="button"
                className={`finos-nav-tab ${navTab === 'home' ? 'active' : ''}`}
                onClick={() => setNavTab('home')}
              >
                <span className="finos-nav-icon-pill">
                  <Home size={18} />
                </span>
                <span>Home</span>
              </button>

              <button
                type="button"
                className="finos-nav-tab"
                onClick={handleStartScan}
              >
                <span className="finos-nav-icon-pill">
                  <ScanLine size={18} />
                </span>
                <span>Scan &amp; Pay</span>
              </button>

              <button
                type="button"
                className={`finos-nav-tab ${navTab === 'insights' ? 'active' : ''}`}
                onClick={() => setNavTab('insights')}
              >
                <span className="finos-nav-icon-pill">
                  <Sparkles size={18} />
                </span>
                <span>Insights</span>
              </button>

              <button
                type="button"
                className="finos-nav-tab"
                onClick={() => setIsHistoryOpen(true)}
              >
                <span className="finos-nav-icon-pill">
                  <Receipt size={18} />
                </span>
                <span>Activity</span>
              </button>
            </nav>
          )}

          <div className="phone-home-indicator-bar">
            <div className="home-bar-pill"></div>
          </div>
        </div>
      </main>

      {/* Modals */}
      <TransactionHistoryModal
        isOpen={isHistoryOpen}
        onClose={() => setIsHistoryOpen(false)}
        transactions={activeLedger.transactions}
        onClearHistory={handleClearActiveHistory}
        onResetBalance={handleResetActivePersona}
        currentBalance={activeLedger.balance}
        personaLabel={personaConfig.label}
        initialBalance={personaConfig.profile.initialBalance}
      />

      <ReceiveMoneyModal
        isOpen={isReceiveOpen}
        onClose={() => setIsReceiveOpen(false)}
        personaConfig={personaConfig}
        onSimulateIncoming={handleSimulateIncoming}
      />

      <SecurityControlsModal
        isOpen={isSecurityOpen}
        onClose={() => setIsSecurityOpen(false)}
        personaConfig={personaConfig}
        isMuted={isMuted}
        onToggleMute={toggleMute}
        onResetPersona={handleResetActivePersona}
        onResetAllPersonas={handleResetAllPersonas}
      />

      {toastMsg && (
        <div className="finos-toast" role="status">
          <CheckCircle2 size={15} style={{ color: personaConfig.theme.accent }} />
          <span>{toastMsg}</span>
        </div>
      )}
    </div>
  );
}
