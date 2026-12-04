import React from 'react';
import {
  Sparkles,
  ArrowUpRight,
  ArrowDownLeft,
  ChevronRight,
  Bot,
  ArrowRight,
  Wallet,
  Users,
  Briefcase,
  TrendingUp,
  PiggyBank
} from 'lucide-react';
import { formatINR } from '../utils/mockData';
import { formatTxnDateTime, PAYMENT_SOURCE_META, STATUS_META } from '../utils/transactionModel';
import { STUDENT_DEMO_PROFILES } from '../config/personaEngine';
import { PersonaIcon } from '../utils/iconMap';
import DynamicPersonaModules from './DynamicPersonaModules';
import ForecastTimelineCard from './ForecastTimelineCard';
import FinancialAlertsSection from './FinancialAlertsSection';

function orderByIds(items, orderedIds, keyName = 'id') {
  if (!Array.isArray(orderedIds) || orderedIds.length === 0) return items;
  const orderMap = new Map(orderedIds.map((id, idx) => [id, idx]));
  return [...items].sort((a, b) => {
    const aIdx = orderMap.has(a[keyName]) ? orderMap.get(a[keyName]) : 999;
    const bIdx = orderMap.has(b[keyName]) ? orderMap.get(b[keyName]) : 999;
    return aIdx - bIdx;
  });
}

export default function PersonaDashboard({
  personaConfig,
  activeProfileId,
  onSelectStudentProfile,
  dashboard,
  contextSource,
  contextLoading,
  balance,
  transactions,
  activeTab,
  moduleState,
  highlightedModuleId,
  approvals = [],
  forecastRefreshKey = 0,
  enabledSpaces = { personal: true, family: true, business: true, investments: true },
  onQuickAction,
  onStartScan,
  onOpenInsights,
  onOpenSpace,
  onTriggerPayment,
  onBoostGoal,
  onResolveApproval,
  onRequestApproval,
  onCollectInvoice,
  onOpenActivity,
  onOpenInspector,
  onOpenAssistant,
  onTogglePin
}) {
  const recentTxns = transactions.slice(0, 3);
  const studentMeta =
    personaConfig.id === 'student' ? STUDENT_DEMO_PROFILES[activeProfileId] : null;

  const orderedQuickActions = orderByIds(
    personaConfig.quickActions,
    dashboard?.rankedQuickActionIds,
    'id'
  );

  const orderedModules = orderByIds(
    personaConfig.modules,
    dashboard?.rankedModuleIds,
    'id'
  );

  const liveInsights =
    Array.isArray(dashboard?.insights) && dashboard.insights.length > 0
      ? dashboard.insights
      : personaConfig.insights;

  const primaryInsight = liveInsights[0];
  const tickerInsights = liveInsights.slice(0, 2);
  const topModule = orderedModules[0];
  const heroEyebrow = studentMeta ? studentMeta.eyebrow : personaConfig.heroCard.eyebrow;
  const heroSecondary = studentMeta ? studentMeta.secondaryPill : personaConfig.heroCard.secondaryPill;
  const tileAccents = ['#38bdf8', '#fb7185', '#fb923c', '#a78bfa'];

  const handleShortcutModule = (modId) => {
    const el = document.getElementById(`finos-module-${modId}`);
    if (el) {
      el.scrollIntoView({ behavior: 'smooth', block: 'center' });
    }
  };

  if (activeTab === 'insights') {
    return (
      <div key={`${activeProfileId}-insights`} className="finos-dashboard-scroll finos-home-pad" style={{ paddingTop: '0.5rem' }}>
        <div className="finos-section-title-row">
          <h2 className="finos-section-title">
            Total Insights &amp; Forecast
          </h2>
          <div style={{ display: 'flex', alignItems: 'center', gap: '0.65rem' }}>
            <button
              type="button"
              className="finos-text-link"
              onClick={onOpenAssistant}
              style={{ display: 'inline-flex', alignItems: 'center', gap: 4 }}
            >
              <Bot size={13} /> Ask AI
            </button>
            <button
              type="button"
              className="finos-text-link"
              onClick={onOpenInspector}
            >
              {contextSource === 'backend' ? 'Context Engine' : 'Local Fallback'}
            </button>
          </div>
        </div>

        {contextLoading && (
          <div className="finos-item-meta">Evaluating financial context...</div>
        )}

        <ForecastTimelineCard
          profileId={activeProfileId}
          personaConfig={personaConfig}
          balance={balance}
          refreshKey={forecastRefreshKey}
        />

        <FinancialAlertsSection
          profileId={activeProfileId}
          personaConfig={personaConfig}
          refreshKey={forecastRefreshKey}
        />

        <div className="finos-sub-list">
          {liveInsights.map((ins) => (
            <div key={ins.id} className="finos-module-card" style={{ padding: '0.85rem 0.95rem' }}>
              <div className="finos-row-between" style={{ marginBottom: '0.3rem' }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: '0.45rem' }}>
                  <Sparkles size={15} style={{ color: personaConfig.theme.accent }} />
                  <span className="finos-item-title">{ins.title}</span>
                </div>
                {ins.metric && (
                  <span className="finos-item-amount" style={{ color: personaConfig.theme.accent, fontSize: '0.8rem' }}>
                    {ins.metric}
                  </span>
                )}
              </div>
              <p className="finos-item-meta" style={{ lineHeight: 1.45 }}>
                {ins.message}
              </p>
            </div>
          ))}
        </div>

        <DynamicPersonaModules
          personaConfig={personaConfig}
          modules={orderedModules}
          balance={balance}
          transactions={transactions}
          moduleState={moduleState}
          highlightedModuleId={highlightedModuleId}
          profileOverrides={studentMeta?.moduleOverrides}
          rankingExplanations={dashboard?.rankingExplanations}
          approvals={approvals}
          onTogglePin={onTogglePin}
          onTriggerPayment={onTriggerPayment}
          onBoostGoal={onBoostGoal}
          onResolveApproval={onResolveApproval}
          onRequestApproval={onRequestApproval}
          onCollectInvoice={onCollectInvoice}
        />
      </div>
    );
  }

  return (
    <div key={`${activeProfileId}-home`} className="finos-dashboard-scroll">
      {/* Student Demo Profile Selector */}
      {personaConfig.id === 'student' && (
        <div className="finos-home-pad">
          <div
            style={{
              display: 'grid',
              gridTemplateColumns: '1fr 1fr',
              gap: '0.4rem',
              background: '#141416',
              padding: '0.25rem',
              borderRadius: '11px',
              border: '1px solid var(--finos-border)'
            }}
          >
            {Object.values(STUDENT_DEMO_PROFILES).map((sp) => {
              const isSelected = activeProfileId === sp.profileId;
              return (
                <button
                  key={sp.profileId}
                  type="button"
                  onClick={() => onSelectStudentProfile(sp.profileId)}
                  style={{
                    padding: '0.4rem 0.5rem',
                    borderRadius: '8px',
                    fontSize: '0.72rem',
                    fontWeight: 600,
                    color: isSelected ? '#ffffff' : 'var(--finos-text-muted)',
                    background: isSelected ? personaConfig.theme.accent : 'transparent',
                    transition: 'all 0.2s ease'
                  }}
                >
                  {sp.label}
                </button>
              );
            })}
          </div>
        </div>
      )}

      {/* Consumer Fintech Hero Showcase */}
      <div className="finos-oled-hero-banner">
        <span className="finos-hero-eyebrow">{heroEyebrow}</span>
        <div className="finos-hero-balance">₹{formatINR(balance)}</div>
        <span className="finos-hero-label">{personaConfig.heroCard.balanceLabel}</span>
        <button
          type="button"
          className="finos-hero-cta-btn"
          onClick={onStartScan || (() => onQuickAction(orderedQuickActions[0]))}
        >
          Pay now
        </button>
        <span className="finos-hero-secondary">{heroSecondary}</span>
      </div>

      <div className="finos-home-pad">
        {/* Money Transfers: 4 Vibrant Circle Icons Directly on #000000 Black */}
        <section>
          <div className="finos-upi-section-head">
            <h2>Money Transfers</h2>
            <button
              type="button"
              className="finos-mini-cap-btn"
              onClick={onOpenInspector}
              title="Inspect live profile priorities"
            >
              <span>{topModule ? topModule.title : 'Priorities'}</span>
              <ArrowRight size={12} />
            </button>
          </div>

          <div className="finos-circle-actions-grid">
            {orderedQuickActions.slice(0, 4).map((action, idx) => (
              <button
                key={action.id}
                type="button"
                className="finos-circle-action-item"
                onClick={() => onQuickAction(action)}
              >
                <span className="finos-circle-icon">
                  <PersonaIcon name={action.icon} size={22} />
                  {idx === 0 && <span className="finos-circle-dot" />}
                </span>
                <span className="finos-circle-label">{action.label}</span>
              </button>
            ))}
          </div>
        </section>

        {/* Horizontal Insight Ticker Strip */}
        {tickerInsights.length > 0 && (
          <div className="finos-ticker-scroll">
            {tickerInsights.map((ins, idx) => (
              <button
                key={ins.id || idx}
                type="button"
                className="finos-ticker-pill"
                onClick={onOpenInsights}
              >
                <span className="finos-ticker-badge">
                  <Sparkles size={13} />
                </span>
                <span className="finos-ticker-msg">
                  {ins.message || primaryInsight?.message}
                </span>
              </button>
            ))}
          </div>
        )}

        {/* Dedicated Spaces: Personal, Family (Neo4j), Business (Neo4j), Investments + Savings */}
        <section>
          <div className="finos-upi-section-head">
            <h2>Your Spaces</h2>
          </div>

          <div className="finos-tile-actions-grid">
            {enabledSpaces.personal && (
              <button
                type="button"
                className="finos-tile-action-item"
                onClick={() => onOpenSpace?.('personal')}
              >
                <span className="finos-dark-square-icon" style={{ '--tile-color': '#38bdf8' }}>
                  <Wallet size={21} />
                </span>
                <span className="finos-circle-label">Personal</span>
              </button>
            )}

            {enabledSpaces.family && (
              <button
                type="button"
                className="finos-tile-action-item"
                onClick={() => onOpenSpace?.('family')}
              >
                <span className="finos-dark-square-icon" style={{ '--tile-color': '#a78bfa' }}>
                  <Users size={21} />
                </span>
                <span className="finos-circle-label">Family</span>
              </button>
            )}

            {enabledSpaces.business && (
              <button
                type="button"
                className="finos-tile-action-item"
                onClick={() => onOpenSpace?.('business')}
              >
                <span className="finos-dark-square-icon" style={{ '--tile-color': '#22d3ee' }}>
                  <Briefcase size={21} />
                </span>
                <span className="finos-circle-label">Business</span>
              </button>
            )}

            {enabledSpaces.investments && (
              <button
                type="button"
                className="finos-tile-action-item"
                onClick={() => onOpenSpace?.('investments')}
              >
                <span className="finos-dark-square-icon" style={{ '--tile-color': '#34d399' }}>
                  <TrendingUp size={21} />
                </span>
                <span className="finos-circle-label">Investments</span>
              </button>
            )}
          </div>

          <div className="finos-more-strip-row">
            <button
              type="button"
              className="finos-more-strip-info"
              onClick={() => onOpenSpace?.('savings')}
            >
              <span>Personal Savings &amp; Goals</span>
              <PiggyBank size={15} style={{ color: '#34d399', flexShrink: 0 }} />
            </button>
            <button
              type="button"
              className="finos-more-strip-btn"
              onClick={onOpenInsights}
            >
              Total Insights <ArrowRight size={13} />
            </button>
          </div>
        </section>

        {/* Adaptive Modules Below Fold (Clean OLED Cards without Loud AI Badges) */}
        <DynamicPersonaModules
          personaConfig={personaConfig}
          modules={orderedModules}
          balance={balance}
          transactions={transactions}
          moduleState={moduleState}
          highlightedModuleId={highlightedModuleId}
          profileOverrides={studentMeta?.moduleOverrides}
          rankingExplanations={dashboard?.rankingExplanations}
          approvals={approvals}
          showRankingMeta={false}
          onTogglePin={onTogglePin}
          onTriggerPayment={onTriggerPayment}
          onBoostGoal={onBoostGoal}
          onResolveApproval={onResolveApproval}
          onRequestApproval={onRequestApproval}
          onCollectInvoice={onCollectInvoice}
        />

        {/* Recent Activity */}
        <div>
          <div className="finos-section-title-row">
            <h3 className="finos-section-title">Recent Activity</h3>
            <button type="button" className="finos-text-link" onClick={onOpenActivity}>
              View all <ChevronRight size={13} style={{ verticalAlign: 'middle' }} />
            </button>
          </div>

          {recentTxns.length === 0 ? (
            <div className="finos-module-card" style={{ textAlign: 'center', padding: '1rem' }}>
              <p className="finos-item-meta">No transactions yet in this profile.</p>
            </div>
          ) : (
            <div className="finos-sub-list">
              {recentTxns.map((txn) => {
                const isCredit = txn.type === 'credit';
                const statusInfo = STATUS_META[txn.status] || STATUS_META.successful;
                const sourceLabel = PAYMENT_SOURCE_META[txn.paymentSource]?.label || 'FinOS';
                return (
                  <button
                    key={txn.txnId}
                    type="button"
                    onClick={onOpenActivity}
                    className="finos-txn-row"
                    style={{ width: '100%', textAlign: 'left' }}
                  >
                    <div
                      className="finos-txn-avatar"
                      style={{ background: txn.merchant?.avatarBg || personaConfig.theme.heroGradient }}
                    >
                      {txn.merchant?.initial || txn.merchant?.name?.charAt(0) || 'M'}
                    </div>
                    <div className="finos-txn-info">
                      <div className="finos-txn-name">{txn.merchant?.name || 'UPI Transfer'}</div>
                      <div className="finos-txn-sub">
                        {sourceLabel} · {formatTxnDateTime(txn.timestamp)} ·{' '}
                        <span style={{ color: statusInfo.color }}>{statusInfo.label}</span>
                      </div>
                    </div>
                    <div className={`finos-txn-amt ${isCredit ? 'credit' : 'debit'}`}>
                      {isCredit ? '+' : '-'}₹{formatINR(txn.amount)}
                    </div>
                    {isCredit ? (
                      <ArrowDownLeft size={14} style={{ color: '#34d399', flexShrink: 0 }} />
                    ) : (
                      <ArrowUpRight size={14} style={{ color: '#a1a1aa', flexShrink: 0 }} />
                    )}
                  </button>
                );
              })}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
