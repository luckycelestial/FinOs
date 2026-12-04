import React, { useState } from 'react';
import { X, QrCode, Copy, CheckCheck, Sparkles, ShieldAlert } from 'lucide-react';
import { formatINR } from '../utils/mockData';

export default function ReceiveMoneyModal({
  isOpen,
  onClose,
  personaConfig,
  onSimulateIncoming
}) {
  const [copied, setCopied] = useState(false);
  const [incomingAmount, setIncomingAmount] = useState(
    personaConfig.id === 'business' ? 1250 : 500
  );

  if (!isOpen) return null;

  const handleCopy = () => {
    navigator.clipboard?.writeText(personaConfig.profile.upiId);
    setCopied(true);
    setTimeout(() => setCopied(false), 1800);
  };

  return (
    <div className="modal-overlay" onClick={onClose}>
      <div className="modal-sheet-container" onClick={(e) => e.stopPropagation()}>
        <div className="modal-header">
          <div className="modal-title-row">
            <QrCode size={20} className="modal-title-icon" style={{ color: personaConfig.theme.accent }} />
            <div>
              <h3>Receive Payment</h3>
              <p className="modal-subtitle">{personaConfig.profile.name} • Mock QR</p>
            </div>
          </div>
          <button type="button" className="modal-close-btn" onClick={onClose} aria-label="Close modal">
            <X size={20} />
          </button>
        </div>

        <div className="demo-disclaimer-compact warning" style={{ marginBottom: '0.75rem' }}>
          <ShieldAlert size={13} />
          <span>DEMO QR • NO REAL BANKING NETWORK</span>
        </div>

        <div className="finos-receive-qr-box">
          <svg viewBox="0 0 100 100" style={{ width: '100%', height: '100%' }}>
            <rect width="100" height="100" fill="#ffffff" rx="6" />
            <rect x="8" y="8" width="24" height="24" fill="#0f172a" rx="4" />
            <rect x="12" y="12" width="16" height="16" fill="#ffffff" rx="2" />
            <rect x="16" y="16" width="8" height="8" fill={personaConfig.theme.accent} rx="1" />
            <rect x="68" y="8" width="24" height="24" fill="#0f172a" rx="4" />
            <rect x="72" y="12" width="16" height="16" fill="#ffffff" rx="2" />
            <rect x="76" y="16" width="8" height="8" fill={personaConfig.theme.accent} rx="1" />
            <rect x="8" y="68" width="24" height="24" fill="#0f172a" rx="4" />
            <rect x="12" y="72" width="16" height="16" fill="#ffffff" rx="2" />
            <rect x="16" y="76" width="8" height="8" fill={personaConfig.theme.accent} rx="1" />
            <rect x="40" y="12" width="6" height="6" fill="#0f172a" />
            <rect x="52" y="12" width="6" height="6" fill="#0f172a" />
            <rect x="44" y="24" width="6" height="6" fill="#0f172a" />
            <rect x="38" y="38" width="24" height="24" fill="#0f172a" rx="4" />
            <circle cx="50" cy="50" r="7" fill={personaConfig.theme.accent} />
            <rect x="12" y="42" width="6" height="6" fill="#0f172a" />
            <rect x="24" y="52" width="6" height="6" fill="#0f172a" />
            <rect x="70" y="44" width="6" height="6" fill="#0f172a" />
            <rect x="82" y="54" width="6" height="6" fill="#0f172a" />
            <rect x="42" y="70" width="6" height="6" fill="#0f172a" />
            <rect x="54" y="82" width="6" height="6" fill="#0f172a" />
            <rect x="72" y="72" width="10" height="10" fill="#0f172a" rx="2" />
          </svg>
        </div>

        <div className="finos-sub-item finos-row-between" style={{ marginBottom: '0.85rem' }}>
          <div>
            <div className="finos-item-meta">UPI Handle</div>
            <div className="mono-text" style={{ fontSize: '0.82rem', fontWeight: 600 }}>
              {personaConfig.profile.upiId}
            </div>
          </div>
          <button type="button" className="finos-action-pill" onClick={handleCopy}>
            {copied ? <CheckCheck size={13} /> : <Copy size={13} />}
            <span>{copied ? 'Copied' : 'Copy'}</span>
          </button>
        </div>

        <div style={{ display: 'flex', gap: '0.45rem', marginBottom: '0.75rem', justifyContent: 'center' }}>
          {[250, 500, 1250, 5000].map((amt) => (
            <button
              key={amt}
              type="button"
              className={`quick-chip-btn ${incomingAmount === amt ? 'active' : ''}`}
              style={{
                borderColor: incomingAmount === amt ? personaConfig.theme.accent : undefined,
                background: incomingAmount === amt ? personaConfig.theme.accentSoft : undefined,
                color: incomingAmount === amt ? '#ffffff' : undefined
              }}
              onClick={() => setIncomingAmount(amt)}
            >
              ₹{amt}
            </button>
          ))}
        </div>

        <button
          type="button"
          className="btn btn-primary"
          onClick={() => {
            onSimulateIncoming(incomingAmount);
            onClose();
          }}
        >
          <Sparkles size={16} />
          <span>Receive +₹{formatINR(incomingAmount)}</span>
        </button>
      </div>
    </div>
  );
}
