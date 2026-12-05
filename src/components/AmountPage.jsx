import React, { useState, useEffect, useRef } from 'react';
import {
  ArrowLeft,
  ShieldCheck,
  MessageSquare,
  AlertCircle,
  AlertTriangle,
  Sparkles,
  Check,
  Building2,
  Lock,
  Send,
  X,
  ExternalLink,
  CheckCircle2,
  XCircle,
  Delete
} from 'lucide-react';
import { DEMO_USER, formatINR } from '../utils/mockData';
import { toPaise, fromPaise } from '../utils/money';
import { BANK_ACCOUNTS_BY_PROFILE } from '../utils/transactionModel';
import { soundFx } from '../utils/audio';
import { finosApi } from '../services/finosApi';
import DemoDisclaimerBadge from './DemoDisclaimerBadge';

export default function AmountPage({
  merchant,
  onBack,
  onProceed,
  onLaunchRealUpiIntent,
  onResolveRealUpi,
  userBalance,
  payerProfile = DEMO_USER,
  activeProfileId = 'student_hostel',
  approvals = [],
  onRequestPaymentApproval
}) {
  const [amount, setAmount] = useState(
    merchant?.defaultAmount ? merchant.defaultAmount.toString() : '500'
  );
  const [note, setNote] = useState(merchant?.note || '');
  const [error, setError] = useState('');
  const [paymentRail, setPaymentRail] = useState(
    merchant?.isExternalRealUpi ? 'real_upi' : 'demo_pin'
  );
  const [pendingExternalTxn, setPendingExternalTxn] = useState(null);
  const [launchingRealUpi, setLaunchingRealUpi] = useState(false);
  const [returnedFromUpiApp, setReturnedFromUpiApp] = useState(false);
  const [noteFocused, setNoteFocused] = useState(false);
  const [showKeypad, setShowKeypad] = useState(() => !merchant?.boundApproval);
  const [assessment, setAssessment] = useState(null);
  const [assessLoading, setAssessLoading] = useState(false);
  const [dismissedIds, setDismissedIds] = useState({});
  const [activeApprovalId, setActiveApprovalId] = useState(
    merchant?.boundApproval?.requestId || null
  );
  const [intentId] = useState(
    () =>
      merchant?.boundApproval?.paymentIntentId ||
      `intent_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`
  );
  const bankAccounts =
    BANK_ACCOUNTS_BY_PROFILE[activeProfileId] || [
      {
        bankAccountId: 'bank_default',
        label: `${payerProfile.bankName} ${payerProfile.accountNumberMasked}`
      }
    ];
  const [selectedBankId, setSelectedBankId] = useState(bankAccounts[0].bankAccountId);
  const selectedBank =
    bankAccounts.find((b) => b.bankAccountId === selectedBankId) || bankAccounts[0];
  const [requestingApproval, setRequestingApproval] = useState(false);
  const inputRef = useRef(null);

  const quickAmounts = [100, 200, 500, 1000, 2000];

  useEffect(() => {
    if (inputRef.current) {
      inputRef.current.focus();
    }
  }, []);

  // Track matching approval status from live shared approvals
  const matchedApproval = approvals.find(
    (a) =>
      (activeApprovalId && a.requestId === activeApprovalId) ||
      a.paymentIntentId === intentId
  );

  // Run intelligent payment preflight assessment whenever amount/note/approval changes
  useEffect(() => {
    const numAmount = parseFloat(amount);
    if (isNaN(numAmount) || numAmount <= 0) {
      setAssessment(null);
      return undefined;
    }

    const controller = new AbortController();
    const timer = setTimeout(async () => {
      setAssessLoading(true);
      try {
        const res = await finosApi.assessPayment(
          {
            profileId: activeProfileId,
            amountPaise: toPaise(numAmount),
            merchant: {
              id: merchant.id,
              name: merchant.name,
              upiId: merchant.upiId,
              category: merchant.category || 'General'
            },
            note: note.trim(),
            approvalId: matchedApproval?.requestId || activeApprovalId,
            paymentIntentId: intentId
          },
          controller.signal
        );
        setAssessment(res);
      } catch (err) {
        if (err.name === 'AbortError') return;
        // Deterministic local fallback preflight check if backend offline
        const amtPaise = toPaise(numAmount);
        const balPaise = toPaise(userBalance);
        const isInsufficient = amtPaise > balPaise;
        setAssessment({
          allowedToProceed: !isInsufficient,
          requiresApproval: false,
          checks: isInsufficient
            ? [
                {
                  id: 'local_insuff',
                  level: 'blocking',
                  title: 'Insufficient balance',
                  message: `Available demo funds: ₹${formatINR(userBalance)}`
                }
              ]
            : [
                {
                  id: 'local_ok',
                  level: 'info',
                  title: 'Local preflight check',
                  message: 'Amount is within available demo balance.'
                }
              ],
          summary: {
            postPaymentBalancePaise: Math.max(0, balPaise - amtPaise)
          }
        });
      } finally {
        setAssessLoading(false);
      }
    }, 180);

    return () => {
      clearTimeout(timer);
      controller.abort();
    };
  }, [
    amount,
    note,
    activeProfileId,
    merchant,
    userBalance,
    matchedApproval?.requestId,
    matchedApproval?.status,
    activeApprovalId,
    intentId
  ]);

  const handleAmountChange = (e) => {
    const val = e.target.value.replace(/[^0-9.]/g, '');
    if ((val.match(/\./g) || []).length > 1) return;
    if (val.includes('.')) {
      const parts = val.split('.');
      if (parts[1].length > 2) return;
    }
    setAmount(val);
    if (error) setError('');
  };

  const handleCustomKeyPress = (key) => {
    if (merchant?.boundApproval) return;
    soundFx.playKeypadClick();
    if (error) setError('');

    setAmount((prev) => {
      const curr = String(prev || '');
      if (key === 'backspace') {
        return curr.length <= 1 ? '' : curr.slice(0, -1);
      }
      if (key === 'clear') {
        return '';
      }
      if (key === '.') {
        if (curr.includes('.')) return curr;
        return curr === '' ? '0.' : `${curr}.`;
      }
      // Digit 0-9
      if (curr.includes('.')) {
        const [, decimals] = curr.split('.');
        if ((decimals || '').length >= 2) return curr;
      }
      if (curr === '0' && key !== '.') {
        return key;
      }
      if (curr.replace('.', '').length >= 6) return curr;
      return `${curr}${key}`;
    });
  };

  // Detect return from external UPI app (`visibilitychange` / `focus`)
  useEffect(() => {
    if (!pendingExternalTxn || typeof window === 'undefined') return undefined;
    const markReturned = () => {
      if (document.visibilityState === 'visible' || document.hasFocus?.()) {
        setReturnedFromUpiApp(true);
      }
    };
    document.addEventListener('visibilitychange', markReturned);
    window.addEventListener('focus', markReturned);
    return () => {
      document.removeEventListener('visibilitychange', markReturned);
      window.removeEventListener('focus', markReturned);
    };
  }, [pendingExternalTxn]);

  // Allow hardware keyboard digits while custom keypad is active
  useEffect(() => {
    if (noteFocused || merchant?.boundApproval || pendingExternalTxn || typeof window === 'undefined') {
      return undefined;
    }
    const onKeyDown = (e) => {
      if (e.key >= '0' && e.key <= '9') {
        e.preventDefault();
        handleCustomKeyPress(e.key);
      } else if (e.key === '.') {
        e.preventDefault();
        handleCustomKeyPress('.');
      } else if (e.key === 'Backspace') {
        e.preventDefault();
        handleCustomKeyPress('backspace');
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [noteFocused, merchant?.boundApproval, pendingExternalTxn]);

  const handleQuickAdd = (inc) => {
    soundFx.playKeypadClick();
    const current = parseFloat(amount) || 0;
    setAmount((current + inc).toString());
    if (error) setError('');
  };

  const handleRequestApproval = async () => {
    const numAmount = parseFloat(amount);
    if (!onRequestPaymentApproval || isNaN(numAmount) || numAmount <= 0) return;

    setRequestingApproval(true);
    try {
      const created = await onRequestPaymentApproval({
        paymentIntentId: intentId,
        merchant,
        amountPaise: toPaise(numAmount),
        note: note.trim() || merchant?.note || 'Purchase request'
      });
      if (created?.requestId) {
        setActiveApprovalId(created.requestId);
      }
    } finally {
      setRequestingApproval(false);
    }
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    const numAmount = parseFloat(amount);

    if (isNaN(numAmount) || numAmount <= 0) {
      setError('Please enter a valid amount greater than ₹0');
      soundFx.playErrorBeep();
      return;
    }

    if (numAmount > 100000) {
      setError('Maximum UPI limit is ₹1,00,000');
      soundFx.playErrorBeep();
      return;
    }

    if (paymentRail === 'real_upi') {
      if (assessment?.requiresApproval && (!matchedApproval || matchedApproval.status !== 'approved')) {
        setError('Parental approval is required before launching UPI app.');
        soundFx.playErrorBeep();
        return;
      }
      if (!onLaunchRealUpiIntent) return;
      setLaunchingRealUpi(true);
      try {
        soundFx.playKeypadClick();
        const result = await onLaunchRealUpiIntent({
          amount: numAmount,
          note: note.trim() || 'UPI transfer',
          approvalId: matchedApproval?.status === 'approved' ? matchedApproval.requestId : null,
          paymentIntentId: intentId,
          categorization: assessment?.categorization || null,
          bankAccountId: selectedBank.bankAccountId,
          bankAccountLabel: selectedBank.label
        });
        if (result?.txn) {
          setPendingExternalTxn(result.txn);
        }
        if (result?.deepLink && typeof document !== 'undefined') {
          const anchor = document.createElement('a');
          anchor.href = result.deepLink;
          anchor.style.display = 'none';
          document.body.appendChild(anchor);
          anchor.click();
          document.body.removeChild(anchor);
        }
      } catch (err) {
        setError(err.message || 'Could not launch installed UPI app.');
        soundFx.playErrorBeep();
      } finally {
        setLaunchingRealUpi(false);
      }
      return;
    }

    if (toPaise(numAmount) > toPaise(userBalance)) {
      setError(`Insufficient demo balance. Available demo funds: ₹${formatINR(userBalance)}`);
      soundFx.playErrorBeep();
      return;
    }

    if (assessment && !assessment.allowedToProceed) {
      const blocking = assessment.checks?.find((c) => c.level === 'blocking');
      setError(blocking?.message || 'Payment blocked by preflight policy.');
      soundFx.playErrorBeep();
      return;
    }

    soundFx.playKeypadClick();
    onProceed({
      amount: numAmount,
      note: note.trim() || 'Demo transfer',
      approvalId: matchedApproval?.status === 'approved' ? matchedApproval.requestId : null,
      paymentIntentId: intentId,
      categorization: assessment?.categorization || null,
      bankAccountId: selectedBank.bankAccountId,
      bankAccountLabel: selectedBank.label
    });
  };

  const visibleChecks = (assessment?.checks || []).filter((c) => !dismissedIds[c.id]);
  const isBlockedByApproval = Boolean(assessment?.requiresApproval);
  const isBlockedDemo = Boolean(assessment && !assessment.allowedToProceed);
  const isBlocked = paymentRail === 'real_upi' ? isBlockedByApproval : isBlockedDemo;

  return (
    <div className="amount-page-container oled-flow-screen">
      {/* Minimal Real-UPI Top Bar with Receiver Identity */}
      <div className="oled-flow-header">
        <button type="button" className="oled-back-btn" onClick={onBack} aria-label="Go back">
          <ArrowLeft size={20} />
        </button>
        <div
          className="oled-mini-avatar"
          style={{ background: merchant.avatarBg || '#00b9f1' }}
        >
          {merchant.initial || merchant.name?.charAt(0) || 'M'}
        </div>
        <div className="oled-header-text">
          <div style={{ display: 'flex', alignItems: 'center', gap: '0.35rem' }}>
            <span className="oled-header-title">{merchant.name}</span>
            <ShieldCheck size={14} style={{ color: '#00b976', flexShrink: 0 }} />
          </div>
          <span className="oled-header-sub">
            {merchant.upiId}
            {merchant.category ? ` · ${merchant.category}` : ''}
          </span>
        </div>
      </div>

      <form onSubmit={handleSubmit} className="oled-amount-form">
        {/* Centered Amount Hero Directly on #000000 Black */}
        <div className="oled-amount-center">
          <div
            className="oled-amount-entry-row"
            onClick={() => !merchant?.boundApproval && setShowKeypad(true)}
          >
            <span className="oled-currency-sign">₹</span>
            <input
              ref={inputRef}
              type="text"
              inputMode="none"
              placeholder="0"
              value={amount}
              onChange={handleAmountChange}
              className="oled-amount-input"
              autoComplete="off"
              readOnly
            />
          </div>

          {error && (
            <div className="oled-inline-error">
              <AlertCircle size={14} />
              <span>{error}</span>
            </div>
          )}

          {!merchant?.boundApproval && (
            <div className="oled-chips-row">
              {quickAmounts.map((val) => (
                <button
                  key={val}
                  type="button"
                  className="oled-amount-chip"
                  onClick={() => handleQuickAdd(val)}
                >
                  +₹{val}
                </button>
              ))}
            </div>
          )}

          <div className="oled-note-box">
            <MessageSquare size={15} style={{ color: 'var(--finos-text-muted)', flexShrink: 0 }} />
            <input
              type="text"
              placeholder="Add a note"
              value={note}
              onFocus={() => setNoteFocused(true)}
              onBlur={() => setNoteFocused(false)}
              onChange={(e) => setNote(e.target.value)}
              className="oled-note-input"
              maxLength={60}
            />
          </div>
        </div>

        {/* Context-Aware Preflight Checks */}
        {(assessLoading || visibleChecks.length > 0) && (
          <div className="oled-preflight-card">
            <div className="finos-row-between">
              <span className="oled-preflight-title">
                <Sparkles size={13} style={{ color: '#00b9f1' }} />
                <span>Payment Check</span>
              </span>
              {assessment?.summary && (
                <span style={{ fontSize: '0.7rem', color: 'var(--finos-text-muted)', fontVariantNumeric: 'tabular-nums' }}>
                  After: ₹{formatINR(fromPaise(assessment.summary.postPaymentBalancePaise))}
                </span>
              )}
            </div>

            {assessLoading && visibleChecks.length === 0 ? (
              <span style={{ fontSize: '0.72rem', color: 'var(--finos-text-muted)' }}>Checking balance &amp; limits...</span>
            ) : (
              visibleChecks.map((chk) => {
                const isBlocking = chk.level === 'blocking';
                const isWarning = chk.level === 'warning';
                const border = isBlocking ? '#ec184a' : isWarning ? '#f59e0b' : '#00b976';
                const textColor = isBlocking
                  ? 'var(--surface-danger-text)'
                  : isWarning
                    ? 'var(--surface-warn-text)'
                    : 'var(--surface-success-text)';

                return (
                  <div
                    key={chk.id}
                    className="oled-preflight-item"
                    style={{ borderLeft: `3px solid ${border}` }}
                  >
                    <div style={{ display: 'flex', gap: '0.45rem', alignItems: 'flex-start' }}>
                      {isBlocking ? (
                        <AlertCircle size={14} style={{ color: '#ec184a', marginTop: 2, flexShrink: 0 }} />
                      ) : isWarning ? (
                        <AlertTriangle size={14} style={{ color: '#f59e0b', marginTop: 2, flexShrink: 0 }} />
                      ) : (
                        <Check size={14} style={{ color: '#00b976', marginTop: 2, flexShrink: 0 }} />
                      )}
                      <div>
                        <div style={{ fontSize: '0.74rem', fontWeight: 700, color: 'var(--finos-text)' }}>
                          {chk.title}
                        </div>
                        <div style={{ fontSize: '0.7rem', color: textColor, lineHeight: 1.35 }}>
                          {chk.message}
                        </div>
                      </div>
                    </div>

                    {chk.dismissible && (
                      <button
                        type="button"
                        onClick={() => setDismissedIds((prev) => ({ ...prev, [chk.id]: true }))}
                        aria-label="Dismiss warning"
                        style={{ color: textColor, padding: 2 }}
                      >
                        <X size={13} />
                      </button>
                    )}
                  </div>
                );
              })
            )}

            {assessment?.categorization && (
              <div
                style={{
                  marginTop: '0.25rem',
                  paddingTop: '0.45rem',
                  borderTop: '1px solid var(--border-default)',
                  display: 'flex',
                  flexDirection: 'column',
                  gap: '0.35rem'
                }}
              >
                <div className="finos-row-between" style={{ fontSize: '0.68rem', color: 'var(--finos-text-muted)' }}>
                  <span>
                    Category: <strong style={{ color: 'var(--finos-text)' }}>{assessment.categorization.category}</strong>
                  </span>
                  <span>{assessment.categorization.reasonCode || assessment.categorization.stage}</span>
                </div>
                {(assessment.categorization.needsUserInput ||
                  assessment.categorization.category === 'Uncategorized') && (
                  <div style={{ display: 'flex', flexDirection: 'column', gap: '0.3rem' }}>
                    <span style={{ fontSize: '0.68rem', color: '#f59e0b', fontWeight: 600 }}>
                      Low confidence — select category to teach FinOS:
                    </span>
                    <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.3rem' }}>
                      {['Food', 'Travel', 'Groceries', 'Household Utility', 'Subscription', 'Inventory'].map((cat) => (
                        <button
                          key={cat}
                          type="button"
                          className="finos-action-pill"
                          style={{ fontSize: '0.66rem', padding: '0.2rem 0.5rem' }}
                          onClick={async () => {
                            const entityType =
                              cat === 'Inventory' || activeProfileId === 'business'
                                ? 'business'
                                : 'personal';
                            try {
                              await finosApi.learnCategoryRule({
                                profileId: activeProfileId,
                                merchantKey: merchant.upiId || merchant.name,
                                category: cat,
                                entityType,
                                merchantName: merchant.name,
                                note: note.trim(),
                                amountPaise: toPaise(parseFloat(amount) || 0)
                              });
                            } catch (_err) {
                              // Keep responsive in offline mode
                            }
                            setAssessment((prev) =>
                              prev
                                ? {
                                    ...prev,
                                    categorization: {
                                      ...prev.categorization,
                                      category: cat,
                                      entityType,
                                      confidence: 0.99,
                                      ambiguous: false,
                                      needsUserInput: false,
                                      stage: 'user_correction',
                                      reasonCode: 'learned_from_correction',
                                      reason: 'learned from your correction'
                                    }
                                  }
                                : prev
                            );
                          }}
                        >
                          {cat}
                        </button>
                      ))}
                    </div>
                  </div>
                )}
              </div>
            )}
          </div>
        )}

        {/* Custom In-App Numeric Keyboard (Auto-shown on QR Scan / Mock QR) */}
        {showKeypad && !noteFocused && !merchant?.boundApproval && !pendingExternalTxn && (
          <div className="oled-amount-keypad" role="group" aria-label="Custom amount keypad">
            {[
              ['1', '2', '3'],
              ['4', '5', '6'],
              ['7', '8', '9'],
              ['.', '0', 'backspace']
            ].map((row, rIdx) => (
              <div key={rIdx} className="keypad-row">
                {row.map((key) => (
                  <button
                    key={key}
                    type="button"
                    className={`oled-amt-key ${key === 'backspace' || key === '.' ? 'fn' : ''}`}
                    onClick={() => handleCustomKeyPress(key)}
                    aria-label={key === 'backspace' ? 'Delete digit' : `Key ${key}`}
                  >
                    {key === 'backspace' ? <Delete size={18} /> : key}
                  </button>
                ))}
              </div>
            ))}
          </div>
        )}

        {/* Bottom Docked Payment Mode + Debit Bank + Pay Button */}
        {pendingExternalTxn ? (
          <div className="oled-pay-dock">
            <div style={{ textAlign: 'center', marginBottom: '0.15rem' }}>
              <strong style={{ display: 'block', fontSize: '0.86rem', color: 'var(--finos-text)' }}>
                {returnedFromUpiApp ? 'Returned from UPI App — Confirm Payment' : 'Confirm UPI App Payment'}
              </strong>
              <span style={{ fontSize: '0.73rem', color: 'var(--finos-text-muted)' }}>
                Launched UPI app for ₹{formatINR(pendingExternalTxn.amount)} to {merchant.name}
              </span>
            </div>

            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '0.5rem' }}>
              <button
                type="button"
                className="oled-primary-cta"
                style={{ background: '#00b976', fontSize: '0.8rem', padding: '0.72rem 0.6rem' }}
                onClick={async () => {
                  const txn = pendingExternalTxn;
                  setPendingExternalTxn(null);
                  await onResolveRealUpi?.(txn, 'successful');
                }}
              >
                <CheckCircle2 size={15} />
                <span>Paid Successfully</span>
              </button>

              <button
                type="button"
                className="oled-secondary-cta"
                style={{ fontSize: '0.8rem', padding: '0.72rem 0.6rem', color: '#ec184a' }}
                onClick={async () => {
                  const txn = pendingExternalTxn;
                  setPendingExternalTxn(null);
                  await onResolveRealUpi?.(txn, 'cancelled');
                }}
              >
                <XCircle size={15} />
                <span>Cancelled / Failed</span>
              </button>
            </div>
          </div>
        ) : (
        <div className="oled-pay-dock">
          {onLaunchRealUpiIntent && (
            <div
              style={{
                display: 'grid',
                gridTemplateColumns: '1fr 1fr',
                gap: '0.35rem',
                background: 'var(--finos-card-inset)',
                padding: '0.24rem',
                borderRadius: '10px',
                border: '1px solid var(--finos-border)'
              }}
            >
              <button
                type="button"
                onClick={() => {
                  soundFx.playKeypadClick();
                  setPaymentRail('real_upi');
                  setError('');
                }}
                style={{
                  padding: '0.42rem 0.4rem',
                  borderRadius: '8px',
                  fontSize: '0.73rem',
                  fontWeight: 600,
                  background: paymentRail === 'real_upi' ? '#00b9f1' : 'transparent',
                  color: paymentRail === 'real_upi' ? '#ffffff' : 'var(--finos-text-muted)'
                }}
              >
                UPI App (Real)
              </button>
              <button
                type="button"
                onClick={() => {
                  soundFx.playKeypadClick();
                  setPaymentRail('demo_pin');
                  setError('');
                }}
                style={{
                  padding: '0.42rem 0.4rem',
                  borderRadius: '8px',
                  fontSize: '0.73rem',
                  fontWeight: 600,
                  background: paymentRail === 'demo_pin' ? '#002e6e' : 'transparent',
                  color: paymentRail === 'demo_pin' ? '#ffffff' : 'var(--finos-text-muted)'
                }}
              >
                Demo PIN (1234)
              </button>
            </div>
          )}

          <div className="oled-bank-row">
            <div className="oled-bank-icon">
              <Building2 size={17} />
            </div>
            <div className="bank-info">
              {paymentRail === 'real_upi' ? (
                <>
                  <div className="bank-name-row">
                    <span className="bank-name">Installed UPI App</span>
                    <span className="account-masked">GPay · PhonePe · Paytm</span>
                  </div>
                  <span className="demo-balance-text">
                    Authorize PIN directly in your UPI app
                  </span>
                </>
              ) : (
                <>
                  {bankAccounts.length > 1 ? (
                    <select
                      aria-label="Select bank account"
                      value={selectedBank.bankAccountId}
                      onChange={(e) => setSelectedBankId(e.target.value)}
                      className="oled-bank-select"
                    >
                      {bankAccounts.map((b) => (
                        <option key={b.bankAccountId} value={b.bankAccountId}>
                          {b.label}
                        </option>
                      ))}
                    </select>
                  ) : (
                    <div className="bank-name-row">
                      <span className="bank-name">{payerProfile.bankName}</span>
                      <span className="account-masked">{payerProfile.accountNumberMasked}</span>
                    </div>
                  )}
                  <span className="demo-balance-text">
                    Demo Balance: <strong>₹{formatINR(userBalance)}</strong>
                  </span>
                </>
              )}
            </div>
            <Check size={16} style={{ color: '#00b976', flexShrink: 0 }} />
          </div>

          {isBlockedByApproval && (!matchedApproval || matchedApproval.status !== 'approved') ? (
            matchedApproval?.status === 'pending' ? (
              <button type="button" className="oled-secondary-cta" disabled>
                <Lock size={15} />
                <span>Waiting for Parent Approval...</span>
              </button>
            ) : (
              <button
                type="button"
                className="oled-primary-cta"
                onClick={handleRequestApproval}
                disabled={requestingApproval || !amount || parseFloat(amount) <= 0}
              >
                <Send size={15} />
                <span>
                  {requestingApproval
                    ? 'Sending Request...'
                    : `Request Approval (₹${amount ? formatINR(amount) : '0'})`}
                </span>
              </button>
            )
          ) : (
            <button
              type="submit"
              className="oled-primary-cta"
              disabled={launchingRealUpi || !amount || parseFloat(amount) <= 0 || isBlocked}
            >
              {paymentRail === 'real_upi' && <ExternalLink size={16} />}
              <span>
                {launchingRealUpi
                  ? 'Opening UPI App...'
                  : paymentRail === 'real_upi'
                    ? `Open UPI App · Pay ₹${amount ? formatINR(amount) : '0'}`
                    : matchedApproval?.status === 'approved'
                      ? `Approved · Pay ₹${amount ? formatINR(amount) : '0'}`
                      : `Pay ₹${amount ? formatINR(amount) : '0'}`}
              </span>
            </button>
          )}
        </div>
        )}
      </form>
    </div>
  );
}
