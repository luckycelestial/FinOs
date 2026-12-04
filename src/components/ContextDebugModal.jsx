import React from 'react';
import { X, SlidersHorizontal, Pin, RefreshCw } from 'lucide-react';

export default function ContextDebugModal({
  isOpen,
  onClose,
  dashboard,
  source,
  personaConfig,
  onTogglePin,
  onRefresh
}) {
  if (!isOpen) return null;

  const explanations = dashboard?.rankingExplanations || {};
  const entries = Object.entries(explanations).sort(
    ([, a], [, b]) => (b.score || 0) - (a.score || 0)
  );

  return (
    <div className="modal-overlay" onClick={onClose}>
      <div className="modal-sheet-container" style={{ maxWidth: 500 }} onClick={(e) => e.stopPropagation()}>
        <div className="modal-header">
          <div className="modal-title-row">
            <SlidersHorizontal size={19} className="modal-title-icon" style={{ color: '#00b9f1' }} />
            <div>
              <h3>Context Engine Inspector</h3>
              <p className="modal-subtitle">
                Profile: <span className="mono-text">{dashboard?.profileId}</span> • Source:{' '}
                <strong style={{ color: source === 'backend' ? 'var(--surface-success-text)' : 'var(--surface-warn-text)' }}>
                  {source === 'backend' ? 'Backend Context Engine' : 'Local Fallback'}
                </strong>
              </p>
            </div>
          </div>
          <button type="button" className="modal-close-btn" onClick={onClose} aria-label="Close inspector">
            <X size={20} />
          </button>
        </div>

        <div className="finos-row-between" style={{ marginBottom: '0.75rem' }}>
          <span className="finos-item-meta">
            Weights: Persona 30% • Behaviour 30% • Urgency 25% • Goal 15%
          </span>
          <button type="button" className="finos-action-pill" onClick={onRefresh}>
            <RefreshCw size={12} />
            <span>Re-score</span>
          </button>
        </div>

        <div style={{ flex: 1, overflowY: 'auto', display: 'flex', flexDirection: 'column', gap: '0.6rem' }}>
          {entries.length === 0 ? (
            <div className="finos-sub-item">
              <div className="finos-item-title">Backend Context Engine offline</div>
              <div className="finos-item-meta" style={{ marginTop: 4 }}>
                Running local baseline persona ordering ({dashboard?.configVersion}). Start the backend API on port 4000 to inspect live deterministic component scores.
              </div>
            </div>
          ) : (
            entries.map(([featureId, info]) => (
              <div key={featureId} className="finos-sub-item">
                <div className="finos-row-between" style={{ marginBottom: '0.3rem' }}>
                  <div>
                    <span className="finos-item-title mono-text" style={{ fontSize: '0.78rem' }}>
                      {featureId}
                    </span>
                    {info.mandatory && (
                      <span className="finos-item-meta" style={{ marginLeft: 8, color: 'var(--surface-success-text)', fontWeight: 700 }}>
                        Mandatory
                      </span>
                    )}
                  </div>
                  <div style={{ display: 'flex', alignItems: 'center', gap: '0.45rem' }}>
                    <span className="finos-item-amount" style={{ color: '#00b9f1' }}>
                      {info.score.toFixed(1)}
                    </span>
                    {!info.mandatory && (
                      <button
                        type="button"
                        className={`finos-action-pill ${info.isPinned ? 'approve' : ''}`}
                        style={{ padding: '0.22rem 0.5rem', fontSize: '0.68rem' }}
                        onClick={() => onTogglePin(featureId)}
                      >
                        <Pin size={11} />
                        <span>{info.isPinned ? 'Pinned' : 'Pin'}</span>
                      </button>
                    )}
                  </div>
                </div>

                <div
                  style={{
                    display: 'grid',
                    gridTemplateColumns: 'repeat(4, 1fr)',
                    gap: '0.35rem',
                    marginBottom: '0.35rem'
                  }}
                >
                  <div className="finos-item-meta">Per: {info.components.personaRelevance}</div>
                  <div className="finos-item-meta">Beh: {info.components.behaviour}</div>
                  <div className="finos-item-meta">Urg: {info.components.urgency}</div>
                  <div className="finos-item-meta">Goal: {info.components.goalRelevance}</div>
                </div>

                <p className="finos-item-meta" style={{ color: 'var(--finos-text)', lineHeight: 1.35 }}>
                  {info.reason}
                </p>
              </div>
            ))
          )}
        </div>
      </div>
    </div>
  );
}
