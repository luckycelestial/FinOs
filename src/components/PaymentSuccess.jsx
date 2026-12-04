import React, { useEffect, useState } from 'react';
import confetti from 'canvas-confetti';
import { 
  Check, 
  Copy, 
  CheckCheck, 
  Share2, 
  Download, 
  RotateCcw, 
  Building2, 
  ShieldAlert, 
  Sparkles, 
  Calendar, 
  Hash, 
  ArrowRight,
  Receipt,
  FileText,
  Users
} from 'lucide-react';
import { formatINR, DEMO_USER } from '../utils/mockData';
import { formatTxnDateTime } from '../utils/transactionModel';
import { soundFx } from '../utils/audio';

export default function PaymentSuccess({ 
  transaction, 
  onDone, 
  onNewPayment,
  onOpenHistory,
  onCreateSplit,
  payerProfile = DEMO_USER
}) {
  const [copiedField, setCopiedField] = useState(null);
  const [showSplitPanel, setShowSplitPanel] = useState(false);
  const [splitCount, setSplitCount] = useState(2);
  const [splitNames, setSplitNames] = useState('');
  const [splitSaved, setSplitSaved] = useState(false);

  useEffect(() => {
    // Play audio chime on mount
    soundFx.playSuccessChime();

    // Trigger celebratory dual-blue + emerald confetti burst
    try {
      confetti({
        particleCount: 85,
        spread: 74,
        origin: { y: 0.55 },
        colors: ['#00b9f1', '#002e6e', '#ec184a', '#00b976', '#ffffff']
      });
    } catch (e) {
      // Confetti fallback
    }
  }, []);

  const handleCopy = (text, fieldName) => {
    soundFx.playKeypadClick();
    navigator.clipboard?.writeText(text);
    setCopiedField(fieldName);
    setTimeout(() => {
      setCopiedField(null);
    }, 2000);
  };

  return (
    <div className="success-page-container oled-flow-screen">
      <div className="oled-success-hero">
        <div className="oled-paid-burst" aria-hidden="true">
          <span className="oled-paid-ring ring-a" />
          <span className="oled-paid-ring ring-b" />
          <div className="oled-success-check">
            <svg viewBox="0 0 52 52" className="oled-paid-svg">
              <path
                className="oled-paid-check-path"
                fill="none"
                d="M14 27.5l8 8 16.5-17"
              />
            </svg>
          </div>
        </div>

        <div className="oled-success-title oled-anim-fade-1">Paid</div>
        <div className="oled-success-amount oled-anim-fade-2">₹{formatINR(transaction.amount)}</div>
        <div className="oled-success-payee oled-anim-fade-2">
          Paid to <strong>{transaction.merchant.name}</strong>
        </div>
      </div>

      <div className="oled-receipt-card oled-anim-slide-up">
        <div className="oled-receipt-head">
          <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
            <Receipt size={14} />
            <span>Transaction Details</span>
          </span>
          <span style={{ color: 'var(--surface-success-text)', fontSize: '0.7rem', fontWeight: 700 }}>
            Simulated · Completed
          </span>
        </div>

        <div className="receipt-details-list">
          <div className="receipt-row">
            <span className="detail-label">UPI ID</span>
            <span className="detail-value mono-text">{transaction.merchant.upiId}</span>
          </div>

          <div className="receipt-row">
            <span className="detail-label">Debited From</span>
            <span className="detail-value">
              {payerProfile.bankName} ({payerProfile.accountNumberMasked})
            </span>
          </div>

          <div className="receipt-row">
            <span className="detail-label">Time</span>
            <span className="detail-value">{formatTxnDateTime(transaction.timestamp)}</span>
          </div>

          <div className="receipt-row">
            <span className="detail-label">Txn ID</span>
            <div className="detail-value-with-copy">
              <span className="mono-text">{transaction.txnId}</span>
              <button
                type="button"
                className="copy-btn"
                onClick={() => handleCopy(transaction.txnId, 'txn')}
                title="Copy Transaction ID"
              >
                {copiedField === 'txn' ? <CheckCheck size={14} className="copied" /> : <Copy size={14} />}
              </button>
            </div>
          </div>

          <div className="receipt-row">
            <span className="detail-label">UTR Ref</span>
            <div className="detail-value-with-copy">
              <span className="mono-text">{transaction.utr}</span>
              <button
                type="button"
                className="copy-btn"
                onClick={() => handleCopy(transaction.utr, 'utr')}
                title="Copy UTR Reference"
              >
                {copiedField === 'utr' ? <CheckCheck size={14} className="copied" /> : <Copy size={14} />}
              </button>
            </div>
          </div>

          {transaction.note && (
            <div className="receipt-row">
              <span className="detail-label">Note</span>
              <span className="detail-value note-text">&ldquo;{transaction.note}&rdquo;</span>
            </div>
          )}
        </div>
      </div>

      {/* Inline Post-Payment Split Panel */}
      {showSplitPanel && (
        <div className="oled-receipt-card" style={{ gap: '0.65rem' }}>
          <div className="oled-receipt-head">
            <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
              <Users size={14} style={{ color: '#00b9f1' }} />
              <span>Split This Expense</span>
            </span>
            <strong style={{ color: 'var(--surface-success-text)', fontSize: '0.82rem', fontVariantNumeric: 'tabular-nums' }}>
              ₹{formatINR(Math.round((Number(transaction.amount || 0) / splitCount) * 100) / 100)} / person
            </strong>
          </div>

          <div className="oled-chips-row" style={{ justifyContent: 'flex-start' }}>
            {[2, 3, 4, 5].map((n) => (
              <button
                key={n}
                type="button"
                className="oled-amount-chip"
                style={{
                  background: splitCount === n ? '#00b9f1' : 'var(--finos-card-inset)',
                  borderColor: splitCount === n ? '#00b9f1' : 'var(--finos-border-strong)',
                  color: splitCount === n ? '#ffffff' : 'var(--finos-text-muted)'
                }}
                onClick={() => {
                  soundFx.playKeypadClick();
                  setSplitCount(n);
                  setSplitSaved(false);
                }}
              >
                {n} people
              </button>
            ))}
          </div>

          <input
            type="text"
            className="oled-text-input"
            style={{ padding: '0.52rem 0.72rem', fontSize: '0.78rem' }}
            placeholder="Names (optional, e.g. Rohan, Priya)"
            value={splitNames}
            onChange={(e) => {
              setSplitNames(e.target.value);
              setSplitSaved(false);
            }}
          />

          <button
            type="button"
            className="oled-primary-cta"
            style={{ padding: '0.7rem 0.9rem', fontSize: '0.82rem' }}
            onClick={() => {
              const perPerson = Math.round((Number(transaction.amount || 0) / splitCount) * 100) / 100;
              const participants = splitNames
                .split(',')
                .map((s) => s.trim())
                .filter(Boolean);
              const shareText = `Split ₹${formatINR(transaction.amount)} paid to ${transaction.merchant.name} across ${splitCount} people: ₹${formatINR(perPerson)} each.`;
              if (typeof navigator !== 'undefined' && navigator.share) {
                navigator.share({ title: 'FinOS Expense Split', text: shareText }).catch(() => {});
              } else {
                navigator.clipboard?.writeText(shareText);
              }
              onCreateSplit?.({
                transaction,
                splitCount,
                participants,
                perPersonAmount: perPerson
              });
              setSplitSaved(true);
            }}
          >
            <Share2 size={15} />
            <span>{splitSaved ? 'Split Recorded & Copied' : `Split ₹${formatINR(Math.round((Number(transaction.amount || 0) / splitCount) * 100) / 100)} Each`}</span>
          </button>
        </div>
      )}

      <div className="oled-success-actions">
        <button id="done-btn" type="button" className="oled-primary-cta" onClick={onDone}>
          <span>Done</span>
        </button>

        <div
          style={{
            display: 'grid',
            gridTemplateColumns: 'repeat(3, 1fr)',
            gap: '0.45rem'
          }}
        >
          <button
            id="split-expense-btn"
            type="button"
            className="oled-secondary-cta"
            style={{ padding: '0.72rem 0.4rem', fontSize: '0.76rem' }}
            onClick={() => {
              soundFx.playKeypadClick();
              setShowSplitPanel((prev) => !prev);
            }}
          >
            <Users size={14} />
            <span>Split</span>
          </button>

          <button
            id="make-another-payment-btn"
            type="button"
            className="oled-secondary-cta"
            style={{ padding: '0.72rem 0.4rem', fontSize: '0.76rem' }}
            onClick={onNewPayment}
          >
            <RotateCcw size={14} />
            <span>Pay Again</span>
          </button>

          <button
            type="button"
            className="oled-secondary-cta"
            style={{ padding: '0.72rem 0.4rem', fontSize: '0.76rem' }}
            onClick={onOpenHistory}
          >
            <FileText size={14} />
            <span>History</span>
          </button>
        </div>
      </div>
    </div>
  );
}
