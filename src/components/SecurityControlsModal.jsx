import React from 'react';
import { X, ShieldCheck, Volume2, VolumeX, RefreshCw, RotateCcw } from 'lucide-react';
import { COMMON_SECURITY_CONTROLS } from '../config/personaEngine';
import { PersonaIcon } from '../utils/iconMap';

export default function SecurityControlsModal({
  isOpen,
  onClose,
  personaConfig,
  isMuted,
  onToggleMute,
  onResetPersona,
  onResetAllPersonas
}) {
  if (!isOpen) return null;

  return (
    <div className="modal-overlay" onClick={onClose}>
      <div className="modal-sheet-container" onClick={(e) => e.stopPropagation()}>
        <div className="modal-header">
          <div className="modal-title-row">
            <ShieldCheck size={20} className="modal-title-icon" style={{ color: personaConfig.theme.accent }} />
            <div>
              <h3>Common Payment & Security Controls</h3>
              <p className="modal-subtitle">Shared across all 5 FinOS personas</p>
            </div>
          </div>
          <button type="button" className="modal-close-btn" onClick={onClose} aria-label="Close modal">
            <X size={20} />
          </button>
        </div>

        <div className="finos-sub-list" style={{ marginBottom: '1rem' }}>
          {COMMON_SECURITY_CONTROLS.controls.map((ctrl) => (
            <div key={ctrl.id} className="finos-sub-item finos-row-between">
              <div style={{ display: 'flex', alignItems: 'center', gap: '0.55rem' }}>
                <span style={{ color: personaConfig.theme.accent }}>
                  <PersonaIcon name={ctrl.icon} size={16} />
                </span>
                <span className="finos-item-title">{ctrl.label}</span>
              </div>
              <span className="mono-text finos-item-meta">{ctrl.value}</span>
            </div>
          ))}

          <div className="finos-sub-item finos-row-between">
            <div style={{ display: 'flex', alignItems: 'center', gap: '0.55rem' }}>
              {isMuted ? <VolumeX size={16} /> : <Volume2 size={16} style={{ color: personaConfig.theme.accent }} />}
              <span className="finos-item-title">UPI Audio Feedback</span>
            </div>
            <button type="button" className="finos-action-pill" onClick={onToggleMute}>
              {isMuted ? 'Muted (Tap to Enable)' : 'Enabled'}
            </button>
          </div>
        </div>

        <div style={{ display: 'flex', flexDirection: 'column', gap: '0.55rem' }}>
          <button
            type="button"
            className="btn btn-secondary"
            onClick={() => {
              onResetPersona();
              onClose();
            }}
          >
            <RefreshCw size={15} />
            <span>Reset {personaConfig.label} Demo Funds & Modules</span>
          </button>

          <button
            type="button"
            className="btn-clear-history"
            style={{ justifyContent: 'center' }}
            onClick={() => {
              onResetAllPersonas();
              onClose();
            }}
          >
            <RotateCcw size={15} />
            <span>Reset Entire Hackathon Demo (All 5 Personas)</span>
          </button>
        </div>
      </div>
    </div>
  );
}
