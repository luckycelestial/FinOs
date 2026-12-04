import React, { useState, useEffect, useRef } from 'react';
import { 
  ArrowLeft, 
  ShieldCheck, 
  CreditCard, 
  MessageSquare, 
  AlertCircle, 
  Sparkles,
  Check,
  Building2,
  Lock
} from 'lucide-react';
import { DEMO_USER, formatINR } from '../utils/mockData';
import { soundFx } from '../utils/audio';
import DemoDisclaimerBadge from './DemoDisclaimerBadge';

export default function AmountPage({ 
  merchant, 
  onBack, 
  onProceed, 
  userBalance,
  payerProfile = DEMO_USER
}) {
  const [amount, setAmount] = useState(merchant?.defaultAmount ? merchant.defaultAmount.toString() : '500');
  const [note, setNote] = useState(merchant?.note || '');
  const [error, setError] = useState('');
  const inputRef = useRef(null);

  // Quick preset amount increments
  const quickAmounts = [100, 200, 500, 1000, 2000];

  useEffect(() => {
    // Focus amount input on mount
    if (inputRef.current) {
      inputRef.current.focus();
    }
  }, []);

  const handleAmountChange = (e) => {
    const val = e.target.value.replace(/[^0-9.]/g, '');
    
    // Prevent multiple decimals
    if ((val.match(/\./g) || []).length > 1) return;
    
    // Max 2 decimal digits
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

    if (numAmount > userBalance) {
      setError(`Insufficient demo balance. Available demo funds: ₹${formatINR(userBalance)}`);
      soundFx.playErrorBeep();
      return;
    }

    soundFx.playKeypadClick();
    onProceed({
      amount: numAmount,
      note: note.trim() || 'Demo transfer'
    });
  };

  return (
    <div className="amount-page-container">
      {/* Top Bar with Back Button */}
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

      {/* Persistent Demo Warning Banner */}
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
            />
          </div>

          {error && (
            <div className="amount-error-message">
              <AlertCircle size={15} />
              <span>{error}</span>
            </div>
          )}

          {/* Quick Amount Chips */}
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
        </div>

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
            <div className="bank-name-row">
              <span className="bank-name">{payerProfile.bankName}</span>
              <span className="account-masked">{payerProfile.accountNumberMasked}</span>
            </div>
            <span className="demo-balance-text">
              Demo Balance: <strong>₹{formatINR(userBalance)}</strong>
            </span>
          </div>
          <div className="bank-check-icon">
            <Check size={16} />
          </div>
        </div>

        {/* Continue to PIN CTA Button */}
        <div className="amount-action-footer">
          <button 
            type="submit" 
            className="btn btn-primary btn-glow btn-large"
            disabled={!amount || parseFloat(amount) <= 0}
          >
            <span>Proceed to Pay ₹{amount ? formatINR(amount) : '0.00'}</span>
            <Sparkles size={18} />
          </button>
          
          <p className="footer-secure-notice">
            <Lock size={12} />
            Next step: Enter 4-digit Demo UPI PIN (1234)
          </p>
        </div>
      </form>
    </div>
  );
}
