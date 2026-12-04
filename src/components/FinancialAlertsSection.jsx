import React, { useState, useEffect } from 'react';
import { ShieldAlert, Sparkles } from 'lucide-react';
import { finosApi } from '../services/finosApi';

export default function FinancialAlertsSection({ profileId, personaConfig, refreshKey }) {
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let active = true;
    setLoading(true);
    finosApi
      .fetchAnomalies(profileId)
      .then((res) => {
        if (active) setData(res);
      })
      .catch(() => {
        if (active) setData(null);
      })
      .finally(() => {
        if (active) setLoading(false);
      });

    return () => {
      active = false;
    };
  }, [profileId, refreshKey]);

  return (
    <section className="finos-module-card" id="finos-alerts-section">
      <div className="finos-module-header">
        <div className="finos-module-title-wrap">
          <div className="finos-module-icon" style={{ background: 'var(--surface-warn-bg)', color: 'var(--surface-warn-text)' }}>
            <ShieldAlert size={16} />
          </div>
          <div>
            <h3 className="finos-module-title">Financial Alerts &amp; Unusual Activity</h3>
            <p className="finos-module-subtitle">
              Statistical pattern alerts (distinct from fraud verdicts)
            </p>
          </div>
        </div>
      </div>

      {loading ? (
        <div className="finos-item-meta">Scanning transaction statistics...</div>
      ) : !data ? (
        <div className="finos-item-meta">Anomaly scanner offline (backend unreachable).</div>
      ) : data.insufficientHistory ? (
        <div className="finos-sub-item finos-item-meta">{data.disclaimer}</div>
      ) : data.alerts.length === 0 ? (
        <div className="finos-sub-item finos-row-between">
          <span className="finos-item-meta" style={{ color: 'var(--surface-success-text)', display: 'inline-flex', alignItems: 'center', gap: 5, fontWeight: 600 }}>
            <Sparkles size={14} style={{ color: '#00b9f1' }} />
            No unusual spending spikes or duplicate charges detected.
          </span>
        </div>
      ) : (
        <div className="finos-sub-list">
          {data.alerts.map((alert) => (
            <div
              key={alert.id}
              className="finos-sub-item"
              style={
                alert.severity === 'warning'
                  ? { background: 'var(--surface-warn-bg)', borderColor: 'var(--surface-warn-border)' }
                  : undefined
              }
            >
              <div className="finos-row-between" style={{ marginBottom: 3 }}>
                <span className="finos-item-title" style={{ color: alert.severity === 'warning' ? 'var(--surface-warn-text)' : 'var(--finos-text)' }}>
                  {alert.title}
                </span>
                <span className="finos-status-tag pending">{alert.metric}</span>
              </div>
              <p className="finos-item-meta" style={{ color: 'var(--finos-text)', lineHeight: 1.4 }}>
                {alert.message}
              </p>
              <div className="finos-item-meta" style={{ fontSize: '0.64rem', marginTop: 4 }}>
                Classification: Unusual Activity • {alert.disclaimer}
              </div>
            </div>
          ))}
        </div>
      )}
    </section>
  );
}
