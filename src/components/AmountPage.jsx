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
  X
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

  const handleSubmit = (e) => {
    e.preventDefault();
    const numAmount = parseFloat(amount);

    if (isNaN(numAmount) || numAmount <= 0) {
      setError('Please enter a valid demo amount greater than ₹0');
      soundFx.playErrorBeep();
      return;
    }

    if (numAmount > 100000) {
      setError('Maximum demo payment limit is ₹1,00,000');
      soundFx.playErrorBeep();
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
  const isBlocked = Boolean(assessment && !assessment.allowedToProceed);

  return (
    <div className="amount-page-container">
      <div className="page-header-nav">
        <button className="back-btn" onClick={onBack} aria-label="Go back to scanner">
          <ArrowLeft size={20} />
        </button>
        <div className="header-title-wrapper">
          <span className="header-title">Payment Details</span>
          <span className="header-subtitle">Step 2 of 4</span>
        </div>
        <div className="header-mock-tag">
          <Lock size={12} />
          <span>Demo Mode</span>
        </div>
      </div>

      <DemoDisclaimerBadge compact={true} />

      <form onSubmit={handleSubmit} className="amount-form">
        {/* Receiver Details Card */}
        <div className="receiver-card">
          <div
            className="receiver-avatar"
            style={{ background: merchant.avatarBg || '#10b981' }}
          >
            {merchant.initial || merchant.name?.charAt(0) || 'M'}
          </div>
          <div className="receiver-details">
            <div className="receiver-name-row">
              <span className="receiver-name">{merchant.name}</span>
              <span className="verified-pill">
                <ShieldCheck size={12} />
                <span>Verified Mock</span>
              </span>
            </div>
            <span className="receiver-upi">{merchant.upiId}</span>
            {merchant.category && (
              <span className="receiver-category-tag">{merchant.category}</span>
            )}
          </div>
        </div>

        {/* Amount Input Section */}
        <div className="amount-input-card">
          <label className="amount-label">Enter Amount to Pay (Demo)</label>
          <div className="amount-input-row">
            <span className="currency-symbol">₹</span>
            <input
              ref={inputRef}
              type="text"
              inputMode="decimal"
              placeholder="0"
              value={amount}
              onChange={handleAmountChange}
              className="amount-big-input"
              autoComplete="off"
              readOnly={Boolean(merchant?.boundApproval)}
            />
          </div>

          {error && (
            <div className="amount-error-message">
              <AlertCircle size={15} />
              <span>{error}</span>
            </div>
          )}

          {!merchant?.boundApproval && (
            <div className="quick-chips-wrapper">
              <span className="chips-label">Quick Add:</span>
              <div className="quick-chips-list">
                {quickAmounts.map((val) => (
                  <button
                    key={val}
                    type="button"
                    className="quick-chip-btn"
                    onClick={() => handleQuickAdd(val)}
                  >
                    +₹{val}
                  </button>
                ))}
              </div>
            </div>
          )}
        </div>

        {/* Intelligent Payment Preflight Assessment Card */}
        {(assessLoading || visibleChecks.length > 0) && (
          <div
            style={{
              background: 'var(--bg-card)',
              border: '1px solid var(--border-default)',
              borderRadius: '16px',
              padding: '0.8rem 0.9rem',
              display: 'flex',
              flexDirection: 'column',
              gap: '0.45rem'
            }}
          >
            <div className="finos-row-between">
              <span
                style={{
                  fontSize: '0.76rem',
                  fontWeight: 700,
                  color: 'var(--text-primary)',
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: 5
                }}
              >
                <Sparkles size={13} style={{ color: 'var(--brand-primary)' }} />
                <span>Payment Preflight Intelligence</span>
              </span>
              {assessment?.summary && (
                <span style={{ fontSize: '0.7rem', color: 'var(--text-muted)', fontVariantNumeric: 'tabular-nums' }}>
                  After: ₹{formatINR(fromPaise(assessment.summary.postPaymentBalancePaise))}
                </span>
              )}
            </div>

            {assessLoading && visibleChecks.length === 0 ? (
              <span style={{ fontSize: '0.73rem', color: 'var(--text-muted)' }}>
                Evaluating budget, commitments &amp; rules...
              </span>
            ) : (
              visibleChecks.map((chk) => {
                const isBlocking = chk.level === 'blocking';
                const isWarning = chk.level === 'warning';
                const bg = isBlocking
                  ? 'var(--surface-danger-bg)'
                  : isWarning
                    ? 'var(--surface-warn-bg)'
                    : 'var(--surface-success-bg)';
                const border = isBlocking
                  ? 'var(--surface-danger-border)'
                  : isWarning
                    ? 'var(--surface-warn-border)'
                    : 'var(--surface-success-border)';
                const textColor = isBlocking
                  ? 'var(--surface-danger-text)'
                  : isWarning
                    ? 'var(--surface-warn-text)'
                    : 'var(--surface-success-text)';

                return (
                  <div
                    key={chk.id}
                    style={{
                      background: bg,
                      border: `1px solid ${border}`,
                      borderRadius: '10px',
                      padding: '0.58rem 0.68rem',
                      display: 'flex',
                      alignItems: 'flex-start',
                      justifyContent: 'space-between',
                      gap: '0.5rem'
                    }}
                  >
                    <div style={{ display: 'flex', gap: '0.45rem', alignItems: 'flex-start' }}>
                      {isBlocking ? (
                        <AlertCircle size={14} style={{ color: 'var(--brand-secondary)', marginTop: 2, flexShrink: 0 }} />
                      ) : isWarning ? (
                        <AlertTriangle size={14} style={{ color: 'var(--semantic-warning)', marginTop: 2, flexShrink: 0 }} />
                      ) : (
                        <Check size={14} style={{ color: 'var(--semantic-success)', marginTop: 2, flexShrink: 0 }} />
                      )}
                      <div>
                        <div style={{ fontSize: '0.75rem', fontWeight: 700, color: 'var(--text-primary)' }}>
                          {chk.title}
                        </div>
                        <div style={{ fontSize: '0.71rem', color: textColor, lineHeight: 1.35 }}>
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
          </div>
        )}

        {/* Optional Note Field */}
        <div className="note-input-wrapper">
          <MessageSquare size={16} className="note-icon" />
          <input
            type="text"
            placeholder="Add a note or remarks (optional demo note)..."
            value={note}
            onChange={(e) => setNote(e.target.value)}
            className="note-input"
            maxLength={60}
          />
        </div>

        {/* Mock Payer Account Selector */}
        <div className="payer-account-card">
          <div className="bank-logo-icon">
            <Building2 size={20} />
          </div>
          <div className="bank-info">
            {bankAccounts.length > 1 ? (
              <select
                aria-label="Select bank account"
                value={selectedBank.bankAccountId}
                onChange={(e) => setSelectedBankId(e.target.value)}
                style={{
                  background: 'var(--bg-card)',
                  color: 'var(--text-primary)',
                  border: '1px solid var(--border-strong)',
                  borderRadius: '8px',
                  padding: '0.26rem 0.48rem',
                  fontSize: '0.76rem',
                  fontWeight: 600,
                  marginBottom: 3
                }}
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
          </div>
          <div className="bank-check-icon">
            <Check size={16} />
          </div>
        </div>

        {/* Continue / Request Approval CTA */}
        <div className="amount-action-footer">
          {isBlockedByApproval && (!matchedApproval || matchedApproval.status !== 'approved') ? (
            matchedApproval?.status === 'pending' ? (
              <button
                type="button"
                className="btn btn-secondary btn-large"
                disabled
              >
                <Lock size={16} />
                <span>Waiting for Parent Approval in Parent Mode...</span>
              </button>
            ) : (
              <button
                type="button"
                className="btn btn-primary btn-large"
                onClick={handleRequestApproval}
                disabled={requestingApproval || !amount || parseFloat(amount) <= 0}
              >
                <Send size={16} />
                <span>
                  {requestingApproval
                    ? 'Sending Request...'
                    : `Request Parent Approval (₹${amount ? formatINR(amount) : '0.00'})`}
                </span>
              </button>
            )
          ) : (
            <button
              type="submit"
              className="btn btn-primary btn-glow btn-large"
              disabled={!amount || parseFloat(amount) <= 0 || isBlocked}
            >
              <span>
                {matchedApproval?.status === 'approved'
                  ? `Authorized • Pay ₹${amount ? formatINR(amount) : '0.00'}`
                  : `Proceed to Pay ₹${amount ? formatINR(amount) : '0.00'}`}
              </span>
              <Sparkles size={18} />
            </button>
          )}

          <p className="footer-secure-notice">
            <Lock size={12} />
            {isBlockedByApproval
              ? 'Switch to Parent Mode to approve or decline this request'
              : 'Next step: Enter 4-digit Demo UPI PIN (1234)'}
          </p>
        </div>
      </form>
    </div>
  );
}
