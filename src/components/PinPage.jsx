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
    <div className="pin-page-container oled-flow-screen">
      {/* Clean Top Bar */}
      <div className="oled-flow-header">
        <button type="button" className="oled-back-btn" onClick={onBack} aria-label="Cancel and go back">
          <ArrowLeft size={20} />
        </button>
        <div className="oled-header-text">
          <span className="oled-header-title">Enter UPI PIN</span>
          <span className="oled-header-sub">
            {payerProfile.bankName} {payerProfile.accountNumberMasked}
          </span>
        </div>
        <button
          type="button"
          className="finos-icon-circle-btn"
          onClick={() => setShowPin((p) => !p)}
          aria-label="Toggle PIN visibility"
        >
          {showPin ? <EyeOff size={15} /> : <Eye size={15} />}
        </button>
      </div>

      {/* Compact Receiver & Amount Strip */}
      <div className="oled-pin-summary">
        <div>
          <span className="finos-item-meta" style={{ display: 'block' }}>Paying to</span>
          <strong style={{ display: 'block', fontSize: '0.9rem', color: 'var(--finos-text)' }}>
            {paymentData.merchant.name}
          </strong>
        </div>
        <strong style={{ fontSize: '1.15rem', color: 'var(--brand-accent)', fontVariantNumeric: 'tabular-nums' }}>
          ₹{formatINR(paymentData.amount)}
        </strong>
      </div>

      {/* PIN Entry Display Area */}
      <div className={`pin-display-wrapper ${isShaking ? 'shake-animation' : ''}`}>
        <div className="pin-prompt-row">
          <Lock size={14} style={{ color: '#00b9f1' }} />
          <h3 className="pin-prompt-title">ENTER 4-DIGIT UPI PIN</h3>
        </div>

        <div className="pin-dots-row">
          {[0, 1, 2, 3].map((index) => {
            const hasDigit = index < pin.length;
            const isCurrent = index === pin.length;
            return (
              <div
                key={index}
                className={`oled-pin-slot ${hasDigit ? 'filled' : ''} ${isCurrent ? 'active' : ''}`}
              >
                {hasDigit ? (
                  showPin ? (
                    <span className="pin-revealed-digit">{pin[index]}</span>
                  ) : (
                    <div className="pin-bullet-dot" />
                  )
                ) : (
                  <div className="pin-empty-dash" />
                )}
              </div>
            );
          })}
        </div>

        {error && (
          <div className="oled-inline-error" style={{ justifyContent: 'center' }}>
            <AlertCircle size={14} />
            <span>{error}</span>
          </div>
        )}

        <div style={{ display: 'flex', justifyContent: 'center', marginTop: '0.35rem' }}>
          <button type="button" className="finos-mini-cap-btn" onClick={handleAutoFillDemoPin}>
            <Sparkles size={12} style={{ color: '#00b9f1' }} />
            <span>Use Demo PIN 1234</span>
          </button>
        </div>
      </div>

      {/* Clean OLED Numeric Keypad */}
      <div className="oled-keypad">
        {keypadNumbers.map((row, rowIndex) => (
          <div key={rowIndex} className="keypad-row">
            {row.map((key) => {
              if (key === 'clear') {
                return (
                  <button
                    key="clear"
                    type="button"
                    className="oled-key key-fn"
                    onClick={handleClear}
                    disabled={pin.length === 0}
                    aria-label="Clear PIN"
                  >
                    CLEAR
                  </button>
                );
              }
              if (key === 'backspace') {
                return (
                  <button
                    key="backspace"
                    type="button"
                    className="oled-key key-fn"
                    onClick={handleBackspace}
                    disabled={pin.length === 0}
                    aria-label="Backspace"
                  >
                    <Delete size={20} />
                  </button>
                );
              }
              return (
                <button
                  key={key}
                  type="button"
                  className="oled-key"
                  onClick={() => handleDigitPress(key)}
                  aria-label={`Digit ${key}`}
                >
                  {key}
                </button>
              );
            })}
          </div>
        ))}
      </div>
    </div>
  );
}
