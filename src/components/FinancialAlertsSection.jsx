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
          <div className="finos-module-icon" style={{ background: '#291e0b', color: '#fbbf24' }}>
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
          <span className="finos-item-meta" style={{ color: '#34d399', display: 'inline-flex', alignItems: 'center', gap: 5 }}>
            <Sparkles size={14} style={{ color: personaConfig.theme.accent }} />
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
                  ? { background: '#291e0b', borderColor: '#593e12' }
                  : undefined
              }
            >
              <div className="finos-row-between" style={{ marginBottom: 3 }}>
                <span className="finos-item-title" style={{ color: alert.severity === 'warning' ? '#fbbf24' : '#f8fafc' }}>
                  {alert.title}
                </span>
                <span className="finos-status-tag pending">{alert.metric}</span>
              </div>
              <p className="finos-item-meta" style={{ color: '#cbd5e1', lineHeight: 1.4 }}>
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
