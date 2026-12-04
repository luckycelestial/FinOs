import React, { useState, useEffect, useCallback } from 'react';
import {
  TrendingDown,
  TrendingUp,
  CalendarClock,
  Sliders,
  RotateCcw,
  AlertTriangle
} from 'lucide-react';
import { finosApi } from '../services/finosApi';
import { formatINR } from '../utils/mockData';
import { fromPaise } from '../utils/money';

function BalanceChart({ series, accentColor }) {
  if (!Array.isArray(series) || series.length < 2) return null;

  const width = 340;
  const height = 110;
  const padX = 10;
  const padY = 14;

  const values = series.map((p) => p.balancePaise);
  const minVal = Math.min(0, ...values);
  const maxVal = Math.max(100, ...values);
  const range = Math.max(1, maxVal - minVal);

  const mapX = (idx) => padX + (idx / (series.length - 1)) * (width - padX * 2);
  const mapY = (val) => height - padY - ((val - minVal) / range) * (height - padY * 2);

  const points = series.map((p, i) => `${mapX(i).toFixed(1)},${mapY(p.balancePaise).toFixed(1)}`).join(' ');
  const zeroY = mapY(0);

  return (
    <svg viewBox={`0 0 ${width} ${height}`} style={{ width: '100%', height: 112, display: 'block' }}>
      {/* Zero line */}
      <line
        x1={padX}
        y1={zeroY}
        x2={width - padX}
        y2={zeroY}
        stroke="var(--finos-border-strong)"
        strokeDasharray="3 3"
        strokeWidth="1"
      />
      {/* Balance polyline */}
      <polyline
        fill="none"
        stroke={accentColor}
        strokeWidth="2.5"
        strokeLinejoin="round"
        strokeLinecap="round"
        points={points}
      />
      {/* Highlight negative dip points in red */}
      {series.map((p, i) =>
        p.isNegative ? (
          <circle
            key={p.day || p.week || i}
            cx={mapX(i)}
            cy={mapY(p.balancePaise)}
            r="3.2"
            fill="#ef4444"
          />
        ) : null
      )}
    </svg>
  );
}

export default function ForecastTimelineCard({
  profileId,
  personaConfig,
  balance,
  refreshKey
}) {
  const [forecast, setForecast] = useState(null);
  const [loading, setLoading] = useState(true);
  const [activeScenario, setActiveScenario] = useState(null);
  const [viewMode, setViewMode] = useState('daily'); // 'daily' | 'weekly13'
  const [error, setError] = useState(null);

  const loadForecast = useCallback(
    async (scenario = null) => {
      setLoading(true);
      setError(null);
      try {
        const data = scenario
          ? await finosApi.simulateForecast(profileId, scenario)
          : await finosApi.fetchForecast(profileId);
        setForecast(data);
        setActiveScenario(scenario);
      } catch (_err) {
        setError('Forecast engine offline');
      } finally {
        setLoading(false);
      }
    },
    [profileId]
  );

  useEffect(() => {
    setActiveScenario(null);
    setViewMode('daily');
    loadForecast(null);
  }, [loadForecast, refreshKey]);

  const activeData = forecast?.scenarioResult || forecast;
  const projections = activeData?.projections;
  const chartSeries =
    viewMode === 'weekly13' && forecast?.weekly13?.length
      ? forecast.weekly13.map((w) => ({
          week: w.week,
          balancePaise: w.endingBalancePaise,
          isNegative: w.isNegative
        }))
      : activeData?.dailySeries || [];

  const scenarioOptions = [
    { label: '+₹1,500 Purchase', scenario: { type: 'new_purchase', amount: 1500, dayOffset: 0 } },
    { label: 'Delay Expense 14d', scenario: { type: 'delay_expense', delayDays: 14 } },
    ...(personaConfig.id === 'business'
      ? [{ label: 'Collect Invoices', scenario: { type: 'collect_invoice' } }]
      : [{ label: '+₹500 Savings', scenario: { type: 'increase_savings', amount: 500 } }])
  ];

  return (
    <section className="finos-module-card" id="finos-forecast-card">
      <div className="finos-module-header">
        <div className="finos-module-title-wrap">
          <div className="finos-module-icon">
            <CalendarClock size={16} />
          </div>
          <div>
            <h3 className="finos-module-title">Financial Future Timeline</h3>
            <p className="finos-module-subtitle">
              {activeScenario ? 'Simulated What-If Forecast (Non-Mutating)' : 'Deterministic 7/30/90-day projection'}
            </p>
          </div>
        </div>

        {personaConfig.id === 'business' && forecast?.weekly13?.length > 0 && (
          <button
            type="button"
            className="finos-action-pill"
            onClick={() => setViewMode((v) => (v === 'daily' ? 'weekly13' : 'daily'))}
          >
            <span>{viewMode === 'daily' ? '13-Week' : '30-Day'}</span>
          </button>
        )}
      </div>

      {loading && !forecast ? (
        <div className="finos-item-meta">Calculating cash-flow timeline...</div>
      ) : error ? (
        <div className="finos-item-meta">{error} (Start backend server to enable projections)</div>
      ) : forecast?.insufficientData ? (
        <div className="finos-sub-item finos-item-meta">{forecast.message}</div>
      ) : (
        <div className="finos-sub-list">
          {/* Projections Grid */}
          <div
            style={{
              display: 'grid',
              gridTemplateColumns: 'repeat(2, 1fr)',
              gap: '0.45rem'
            }}
          >
            <div className="finos-sub-item" style={{ padding: '0.5rem' }}>
              <div className="finos-item-meta" style={{ fontSize: '0.64rem' }}>Now</div>
              <div className="finos-item-amount" style={{ fontSize: '0.76rem' }}>
                ₹{formatINR(balance)}
              </div>
            </div>
            <div className="finos-sub-item" style={{ padding: '0.5rem' }}>
              <div className="finos-item-meta" style={{ fontSize: '0.64rem' }}>7 Days</div>
              <div
                className="finos-item-amount"
                style={{
                  fontSize: '0.76rem',
                  color: (projections?.days7 ?? 0) < 0 ? 'var(--brand-secondary)' : 'var(--finos-text)'
                }}
              >
                ₹{formatINR(fromPaise(projections?.days7 ?? 0))}
              </div>
            </div>
            <div className="finos-sub-item" style={{ padding: '0.5rem' }}>
              <div className="finos-item-meta" style={{ fontSize: '0.64rem' }}>30 Days</div>
              <div
                className="finos-item-amount"
                style={{
                  fontSize: '0.76rem',
                  color: (projections?.days30 ?? 0) < 0 ? 'var(--brand-secondary)' : 'var(--finos-text)'
                }}
              >
                ₹{formatINR(fromPaise(projections?.days30 ?? 0))}
              </div>
            </div>
            <div className="finos-sub-item" style={{ padding: '0.5rem' }}>
              <div className="finos-item-meta" style={{ fontSize: '0.64rem' }}>90 Days</div>
              <div
                className="finos-item-amount"
                style={{
                  fontSize: '0.76rem',
                  color: (projections?.days90 ?? 0) < 0 ? 'var(--brand-secondary)' : 'var(--finos-text)'
                }}
              >
                ₹{formatINR(fromPaise(projections?.days90 ?? 0))}
              </div>
            </div>
          </div>

          {/* Interactive Timeline Chart */}
          <div className="finos-sub-item" style={{ padding: '0.5rem 0.6rem' }}>
            <div className="finos-row-between" style={{ marginBottom: 2 }}>
              <span className="finos-item-meta" style={{ fontSize: '0.68rem' }}>
                {viewMode === 'weekly13' ? '13-Week Working Capital Curve' : '30-Day Balance Curve'}
              </span>
              <span className="finos-item-meta" style={{ fontSize: '0.68rem' }}>
                Min: ₹{formatINR(fromPaise(activeData?.minimumProjectedBalancePaise ?? 0))}
              </span>
            </div>
            <BalanceChart
              series={chartSeries}
              accentColor={activeData?.firstShortageDate ? '#f59e0b' : '#00b9f1'}
            />
          </div>

          {/* Shortage Callout */}
          {activeData?.firstShortageDate ? (
            <div
              className="finos-sub-item"
              style={{ background: 'var(--surface-danger-bg)', borderColor: 'var(--surface-danger-border)' }}
            >
              <div className="finos-row-between">
                <span className="finos-item-title" style={{ color: 'var(--surface-danger-text)', display: 'inline-flex', alignItems: 'center', gap: 5 }}>
                  <AlertTriangle size={14} />
                  Predicted Shortage: {activeData.firstShortageDate}
                </span>
                <span className="finos-item-amount" style={{ color: 'var(--surface-danger-text)' }}>
                  -₹{formatINR(fromPaise(activeData.shortageAmountPaise))}
                </span>
              </div>
              {forecast?.suggestedActions?.[0] && (
                <div className="finos-item-meta" style={{ color: 'var(--surface-danger-text)', marginTop: 4 }}>
                  Suggested: {forecast.suggestedActions[0].label}
                </div>
              )}
            </div>
          ) : (
            <div className="finos-sub-item finos-row-between" style={{ background: 'var(--surface-success-bg)', borderColor: 'var(--surface-success-border)' }}>
              <span className="finos-item-meta" style={{ color: 'var(--surface-success-text)', display: 'inline-flex', alignItems: 'center', gap: 5, fontWeight: 600 }}>
                <TrendingUp size={14} />
                {forecast?.scenarioResult?.shortageResolved
                  ? 'Scenario resolves predicted cash shortage.'
                  : 'No negative balance projected in horizon.'}
              </span>
            </div>
          )}

          {/* Scenario Simulator Controls */}
          <div>
            <div className="finos-row-between" style={{ marginBottom: '0.4rem' }}>
              <span className="finos-item-meta" style={{ display: 'inline-flex', alignItems: 'center', gap: 5 }}>
                <Sliders size={12} /> What-If Scenario Simulator
              </span>
              {activeScenario && (
                <button
                  type="button"
                  className="finos-text-link"
                  onClick={() => loadForecast(null)}
                  style={{ display: 'inline-flex', alignItems: 'center', gap: 3 }}
                >
                  <RotateCcw size={11} /> Reset
                </button>
              )}
            </div>
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.4rem' }}>
              {scenarioOptions.map((opt) => {
                const isSelected = activeScenario?.type === opt.scenario.type;
                return (
                  <button
                    key={opt.label}
                    type="button"
                    className={`finos-action-pill ${isSelected ? 'approve' : ''}`}
                    onClick={() => loadForecast(opt.scenario)}
                  >
                    <span>{opt.label}</span>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Upcoming Commitments & Income Timeline */}
          {forecast?.commitmentsTimeline?.length > 0 && (
            <div className="finos-sub-list" style={{ gap: '0.35rem' }}>
              <span className="finos-item-meta">Upcoming Commitments &amp; Expected Income</span>
              {forecast.commitmentsTimeline.slice(0, 4).map((item, idx) => (
                <div key={`${item.date}-${idx}`} className="finos-sub-item finos-row-between" style={{ padding: '0.45rem 0.65rem' }}>
                  <div>
                    <div className="finos-item-title" style={{ fontSize: '0.76rem' }}>{item.title}</div>
                    <div className="finos-item-meta" style={{ fontSize: '0.66rem' }}>
                      {item.date} • {item.sourceType === 'expected_income' ? 'Expected Income' : 'Scheduled Commitment'}
                    </div>
                  </div>
                  <span
                    className="finos-item-amount"
                    style={{
                      fontSize: '0.78rem',
                      color: item.direction === 'inflow' ? 'var(--surface-success-text)' : 'var(--finos-text)',
                      display: 'inline-flex',
                      alignItems: 'center',
                      gap: 3
                    }}
                  >
                    {item.direction === 'inflow' ? <TrendingUp size={12} /> : <TrendingDown size={12} />}
                    {item.direction === 'inflow' ? '+' : '-'}₹{formatINR(fromPaise(item.amountPaise))}
                  </span>
                </div>
              ))}
            </div>
          )}
        </div>
      )}
    </section>
  );
}
