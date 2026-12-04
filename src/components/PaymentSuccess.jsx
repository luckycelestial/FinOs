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
  FileText
} from 'lucide-react';
import { formatINR, DEMO_USER } from '../utils/mockData';
import { formatTxnDateTime } from '../utils/transactionModel';
import { soundFx } from '../utils/audio';

export default function PaymentSuccess({ 
  transaction, 
  onDone, 
  onNewPayment,
  onOpenHistory,
  payerProfile = DEMO_USER
}) {
  const [copiedField, setCopiedField] = useState(null);
  const [showReceiptDetails, setShowReceiptDetails] = useState(true);

  useEffect(() => {
    // Play audio chime on mount
    soundFx.playSuccessChime();

    // Trigger celebratory confetti burst
    try {
      confetti({
        particleCount: 80,
        spread: 70,
        origin: { y: 0.6 },
        colors: ['#10b981', '#34d399', '#6ee7b7', '#3b82f6', '#f59e0b']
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
          <span style={{ color: '#22c55e', fontSize: '0.7rem', fontWeight: 700 }}>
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

      <div className="oled-success-actions">
        <button id="done-btn" type="button" className="oled-primary-cta" onClick={onDone}>
          <span>Done</span>
        </button>

        <div className="success-secondary-actions">
          <button
            id="make-another-payment-btn"
            type="button"
            className="oled-secondary-cta"
            onClick={onNewPayment}
          >
            <RotateCcw size={15} />
            <span>Pay Again</span>
          </button>

          <button type="button" className="oled-secondary-cta" onClick={onOpenHistory}>
            <FileText size={15} />
            <span>History</span>
          </button>
        </div>
      </div>
    </div>
  );
}
