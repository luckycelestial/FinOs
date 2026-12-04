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
    <div className="success-page-container">
      {/* Top Crucial Warning Header */}
      <div className="success-disclaimer-banner">
        <ShieldAlert size={18} className="banner-alert-icon" />
        <div className="banner-text-content">
          <strong>MOCK PAYMENT – NO MONEY WAS TRANSFERRED</strong>
          <span>This is an educational college project demonstration only.</span>
        </div>
      </div>

      <div className="success-card-main">
        {/* Dual-Blue Hero Confirmation Band */}
        <div className="success-hero-band">
          <div className="success-icon-wrapper">
            <div className="success-pulse-ring ring-1"></div>
            <div className="success-pulse-ring ring-2"></div>
            <div className="success-circle">
              <svg viewBox="0 0 52 52" className="checkmark-svg">
                <circle
                  className="checkmark-circle"
                  cx="26"
                  cy="26"
                  r="23"
                  fill="none"
                />
                <path
                  className="checkmark-check"
                  fill="none"
                  d="M14.1 27.2l7.1 7.2 16.7-16.8"
                />
              </svg>
            </div>
          </div>

          <h2 className="success-title">Demo Payment Successful</h2>

          <div className="success-amount-display">
            <span className="currency-sign">₹</span>
            <span className="amount-digits">{formatINR(transaction.amount)}</span>
          </div>

          <div className="success-receiver-pill">
            <div
              className="mini-avatar"
              style={{ background: transaction.merchant.avatarBg || '#00b9f1' }}
            >
              {transaction.merchant.initial || transaction.merchant.name?.charAt(0)}
            </div>
            <div className="receiver-text-col">
              <span className="paid-to-label">Paid to</span>
              <span className="paid-to-name">{transaction.merchant.name}</span>
            </div>
          </div>
        </div>

        {/* Transaction Summary Card */}
        <div className="transaction-receipt-card">
          <div className="receipt-header">
            <div className="receipt-title-row">
              <Receipt size={16} />
              <span>Demo Transaction Receipt</span>
            </div>
            <span className="badge-demo-status">Completed (Demo)</span>
          </div>

          <div className="receipt-divider"></div>

          <div className="receipt-details-list">
            <div className="receipt-row">
              <span className="detail-label">Receiver UPI ID</span>
              <span className="detail-value mono-text">{transaction.merchant.upiId}</span>
            </div>

            <div className="receipt-row">
              <span className="detail-label">Debited From</span>
              <span className="detail-value">{payerProfile.bankName} ({payerProfile.accountNumberMasked})</span>
            </div>

            <div className="receipt-row">
              <span className="detail-label">Date & Time</span>
              <span className="detail-value">{formatTxnDateTime(transaction.timestamp)}</span>
            </div>

            <div className="receipt-row">
              <span className="detail-label">Demo Txn ID</span>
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
              <span className="detail-label">UPI Ref / UTR No.</span>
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
                <span className="detail-label">Remark / Note</span>
                <span className="detail-value note-text">"{transaction.note}"</span>
              </div>
            )}
          </div>
        </div>

        {/* Action Buttons */}
        <div className="success-action-buttons">
          <button 
            id="make-another-payment-btn"
            className="btn btn-primary btn-glow"
            onClick={onNewPayment}
          >
            <RotateCcw size={18} />
            <span>Make Another Demo Payment</span>
          </button>

          <div className="success-secondary-actions">
            <button 
              id="done-btn"
              className="btn btn-secondary"
              onClick={onDone}
            >
              <span>Done</span>
            </button>

            <button 
              className="btn btn-secondary"
              onClick={onOpenHistory}
            >
              <FileText size={16} />
              <span>History</span>
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
