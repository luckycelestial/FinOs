import React, { useState } from 'react';
import { X, QrCode, Copy, CheckCheck, Sparkles } from 'lucide-react';
import { formatINR } from '../utils/mockData';
import RealQrCode from './RealQrCode';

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
      <div className="modal-sheet-container oled-modal-sheet" onClick={(e) => e.stopPropagation()}>
        <div className="modal-header">
          <div className="modal-title-row">
            <QrCode size={20} style={{ color: personaConfig.theme.accent }} />
            <div>
              <h3>My UPI QR Code</h3>
              <p className="modal-subtitle">{personaConfig.profile.name}</p>
            </div>
          </div>
          <button type="button" className="modal-close-btn" onClick={onClose} aria-label="Close modal">
            <X size={20} />
          </button>
        </div>

        <div className="finos-receive-qr-box">
          <RealQrCode
            upiId={personaConfig.profile.upiId}
            name={personaConfig.profile.name}
            amount={incomingAmount}
            size={172}
          />
        </div>

        <div className="finos-sub-item finos-row-between" style={{ marginBottom: '0.85rem' }}>
          <div>
            <div className="finos-item-meta">UPI ID</div>
            <div className="mono-text" style={{ fontSize: '0.82rem', fontWeight: 600 }}>
              {personaConfig.profile.upiId}
            </div>
          </div>
          <button type="button" className="finos-action-pill" onClick={handleCopy}>
            {copied ? <CheckCheck size={13} /> : <Copy size={13} />}
            <span>{copied ? 'Copied' : 'Copy'}</span>
          </button>
        </div>

        <div style={{ display: 'flex', gap: '0.45rem', marginBottom: '0.85rem', justifyContent: 'center' }}>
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
          className="oled-primary-cta"
          onClick={() => {
            onSimulateIncoming(incomingAmount);
            onClose();
          }}
        >
          <Sparkles size={16} />
          <span>Receive ₹{formatINR(incomingAmount)}</span>
        </button>
      </div>
    </div>
  );
}
