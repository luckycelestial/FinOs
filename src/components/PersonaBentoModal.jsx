import React from 'react';
import { X, Sparkles, ArrowRight } from 'lucide-react';
import { PERSONA_ORDER, PERSONA_CONFIGS } from '../config/personaEngine';
import { formatINR } from '../utils/mockData';
import { PersonaIcon } from '../utils/iconMap';

export default function PersonaBentoModal({
  isOpen,
  onClose,
  activePersonaId,
  personaBalances,
  onSelectPersona
}) {
  if (!isOpen) return null;

  return (
    <div className="finos-bento-backdrop" onClick={onClose}>
      <div className="finos-bento-modal" onClick={(e) => e.stopPropagation()}>
        <div className="finos-row-between" style={{ marginBottom: '0.35rem' }}>
          <div>
            <h2 style={{ fontFamily: 'var(--font-display)', fontSize: '1.2rem', fontWeight: 800 }}>
              FinOS Adaptive Experience Matrix
            </h2>
            <p className="finos-item-meta">
              One unified financial infrastructure dynamically rendering 5 distinct persona surfaces.
            </p>
          </div>
          <button type="button" className="modal-close-btn" onClick={onClose} aria-label="Close overview">
            <X size={20} />
          </button>
        </div>

        <div className="finos-bento-grid">
          {PERSONA_ORDER.map((id) => {
            const cfg = PERSONA_CONFIGS[id];
            const bal = personaBalances[id] ?? cfg.profile.initialBalance;
            const isCurrent = id === activePersonaId;

            return (
              <button
                key={id}
                type="button"
                className="finos-bento-card"
                style={{
                  '--bento-accent': cfg.theme.accent,
                  '--bento-glow': cfg.theme.glow,
                  borderColor: isCurrent ? cfg.theme.accent : undefined
                }}
                onClick={() => {
                  onSelectPersona(id);
                  onClose();
                }}
              >
                <div className="finos-row-between" style={{ width: '100%' }}>
                  <span style={{ fontFamily: 'var(--font-display)', fontWeight: 700, fontSize: '0.95rem', color: '#f8fafc' }}>
                    {cfg.modeTitle}
                  </span>
                  <span style={{ fontSize: '0.72rem', fontWeight: 600, color: cfg.theme.accent }}>
                    {isCurrent ? 'Active' : 'Switch'} <ArrowRight size={11} style={{ verticalAlign: 'middle' }} />
                  </span>
                </div>

                <div className="finos-bento-hero" style={{ background: cfg.theme.heroGradient, width: '100%' }}>
                  <div style={{ fontSize: '0.72rem', opacity: 0.9 }}>{cfg.heroCard.eyebrow}</div>
                  <div style={{ fontFamily: 'var(--font-display)', fontSize: '1.55rem', fontWeight: 800, margin: '0.15rem 0' }}>
                    ₹{formatINR(bal)}
                  </div>
                  <div style={{ fontSize: '0.68rem', opacity: 0.88 }}>{cfg.heroCard.balanceLabel}</div>
                </div>

                <div className="finos-bento-actions" style={{ width: '100%' }}>
                  {cfg.quickActions.map((qa) => (
                    <div key={qa.id} className="finos-bento-action-item">
                      <span style={{ color: cfg.theme.accent }}>
                        <PersonaIcon name={qa.icon} size={17} />
                      </span>
                      <span>{qa.label}</span>
                    </div>
                  ))}
                </div>

                <div className="finos-bento-insight" style={{ width: '100%' }}>
                  <Sparkles size={13} style={{ color: cfg.theme.accent, flexShrink: 0 }} />
                  <span>{cfg.primaryInsight.message}</span>
                </div>
              </button>
            );
          })}
        </div>
      </div>
    </div>
  );
}
