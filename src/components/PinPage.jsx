import React, { useState, useEffect } from 'react';
import { 
  ArrowLeft, 
  ShieldCheck, 
  Lock, 
  Delete, 
  AlertCircle, 
  HelpCircle,
  Eye,
  EyeOff,
  Building2,
  Sparkles
} from 'lucide-react';
import { DEMO_PIN, DEMO_USER, formatINR } from '../utils/mockData';
import { soundFx } from '../utils/audio';
import DemoDisclaimerBadge from './DemoDisclaimerBadge';

export default function PinPage({ 
  paymentData, 
  onBack, 
  onSuccess,
  payerProfile = DEMO_USER
}) {
  const [pin, setPin] = useState('');
  const [error, setError] = useState('');
  const [isShaking, setIsShaking] = useState(false);
  const [showPin, setShowPin] = useState(false);

  // Listen to physical keyboard events
  useEffect(() => {
    const handleKeyDown = (e) => {
      if (e.key >= '0' && e.key <= '9') {
        handleDigitPress(e.key);
      } else if (e.key === 'Backspace') {
        handleBackspace();
      } else if (e.key === 'Enter') {
        if (pin.length === 4) {
          validateAndSubmit(pin);
        }
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [pin]);

  const handleDigitPress = (digit) => {
    if (pin.length >= 4) return;
    
    soundFx.playKeypadClick();
    const newPin = pin + digit;
    setPin(newPin);
    if (error) setError('');

    // Auto-validate when 4th digit is entered
    if (newPin.length === 4) {
      setTimeout(() => {
        validateAndSubmit(newPin);
      }, 200);
    }
  };

  const handleBackspace = () => {
    soundFx.playKeypadClick();
    setPin(prev => prev.slice(0, -1));
    if (error) setError('');
  };

  const handleClear = () => {
    soundFx.playKeypadClick();
    setPin('');
    if (error) setError('');
  };

  const handleAutoFillDemoPin = () => {
    soundFx.playKeypadClick();
    setPin(DEMO_PIN);
    setError('');
    setTimeout(() => {
      validateAndSubmit(DEMO_PIN);
    }, 250);
  };

  const validateAndSubmit = (enteredPin) => {
    if (enteredPin === DEMO_PIN) {
      // Correct PIN - Proceed to Processing
      setError('');
      onSuccess();
    } else {
      // Incorrect PIN - Trigger shake and error
      soundFx.playErrorBeep();
      setError('Incorrect demo PIN. Use 1234.');
      setIsShaking(true);
      setTimeout(() => {
        setIsShaking(false);
        setPin('');
      }, 700);
    }
  };

  const keypadNumbers = [
    ['1', '2', '3'],
    ['4', '5', '6'],
    ['7', '8', '9'],
    ['clear', '0', 'backspace']
  ];

  return (
    <div className="pin-page-container">
      {/* Top Navigation */}
      <div className="page-header-nav">
        <button className="back-btn" onClick={onBack} aria-label="Cancel and go back">
          <ArrowLeft size={20} />
        </button>
        <div className="header-title-wrapper">
          <span className="header-title">Enter Demo UPI PIN</span>
          <span className="header-subtitle">Step 3 of 4</span>
        </div>
        <div className="header-security-badge">
          <ShieldCheck size={14} />
          <span>Demo UPI</span>
        </div>
      </div>

      {/* Top Disclaimer Badge */}
      <DemoDisclaimerBadge compact={true} />

      {/* Payment Summary Header */}
      <div className="pin-summary-card">
        <div className="pin-summary-row">
          <div className="pin-summary-receiver">
            <span className="paying-to-label">Paying to</span>
            <strong className="paying-to-name">{paymentData.merchant.name}</strong>
          </div>
          <div className="pin-summary-amount">
            <span className="amount-label">Amount</span>
            <strong className="amount-val">₹{formatINR(paymentData.amount)}</strong>
          </div>
        </div>
        <div className="pin-bank-indicator">
          <Building2 size={13} />
          <span>{payerProfile.bankName} {payerProfile.accountNumberMasked}</span>
        </div>
      </div>

      {/* PIN Entry Display Area */}
      <div className={`pin-display-wrapper ${isShaking ? 'shake-animation' : ''}`}>
        <div className="pin-prompt-row">
          <Lock size={16} className="lock-icon" />
          <h3 className="pin-prompt-title">ENTER 4-DIGIT DEMO UPI PIN</h3>
        </div>

        {/* 4 Masked PIN Indicator Circles/Boxes */}
        <div className="pin-dots-row">
          {[0, 1, 2, 3].map((index) => {
            const hasDigit = index < pin.length;
            const isCurrent = index === pin.length;
            return (
              <div 
                key={index} 
                className={`pin-dot-box ${hasDigit ? 'filled' : ''} ${isCurrent ? 'active-focus' : ''}`}
              >
                {hasDigit ? (
                  showPin ? (
                    <span className="pin-revealed-digit">{pin[index]}</span>
                  ) : (
                    <div className="pin-bullet-dot"></div>
                  )
                ) : (
                  <div className="pin-empty-dash"></div>
                )}
              </div>
            );
          })}
        </div>

        {/* Error message */}
        {error && (
          <div className="pin-error-toast">
            <AlertCircle size={15} />
            <span>{error}</span>
          </div>
        )}

        {/* Demo PIN Helper Chip */}
        <div className="demo-pin-hint-container">
          <button 
            type="button" 
            className="demo-pin-hint-pill"
            onClick={handleAutoFillDemoPin}
          >
            <Sparkles size={14} />
            <span>Demo PIN is <strong>1234</strong> (Tap to fill & pay)</span>
          </button>
        </div>
      </div>

      {/* On-Screen Numeric Keypad UI */}
      <div className="numeric-keypad-container">
        {keypadNumbers.map((row, rowIndex) => (
          <div key={rowIndex} className="keypad-row">
            {row.map((key) => {
              if (key === 'clear') {
                return (
                  <button
                    key="clear"
                    type="button"
                    className="keypad-key key-function"
                    onClick={handleClear}
                    disabled={pin.length === 0}
                    aria-label="Clear PIN"
                  >
                    <span>CLEAR</span>
                  </button>
                );
              }

              if (key === 'backspace') {
                return (
                  <button
                    key="backspace"
                    type="button"
                    className="keypad-key key-function"
                    onClick={handleBackspace}
                    disabled={pin.length === 0}
                    aria-label="Backspace"
                  >
                    <Delete size={22} />
                  </button>
                );
              }

              return (
                <button
                  key={key}
                  type="button"
                  className="keypad-key key-digit"
                  onClick={() => handleDigitPress(key)}
                  aria-label={`Digit ${key}`}
                >
                  <span className="digit-label">{key}</span>
                </button>
              );
            })}
          </div>
        ))}
      </div>
    </div>
  );
}
