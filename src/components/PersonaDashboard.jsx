import React from 'react';
import { Sparkles, ArrowUpRight, ArrowDownLeft, ChevronRight, SlidersHorizontal, Bot } from 'lucide-react';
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
  onQuickAction,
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
  const topModule = orderedModules[0];
  const topModuleScore = topModule ? dashboard?.rankingExplanations?.[topModule.id]?.score : null;
  const heroEyebrow = studentMeta ? studentMeta.eyebrow : personaConfig.heroCard.eyebrow;
  const heroSecondary = studentMeta ? studentMeta.secondaryPill : personaConfig.heroCard.secondaryPill;

  if (activeTab === 'insights') {
    return (
      <div key={`${activeProfileId}-insights`} className="finos-dashboard-scroll">
        <div className="finos-section-title-row">
          <h2 className="finos-section-title">
            Intelligence &amp; Forecast • {studentMeta ? studentMeta.label : personaConfig.label}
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
      {/* Dual Student Profile Selector for Personalization Demo */}
      {personaConfig.id === 'student' && (
        <div
          style={{
            display: 'grid',
            gridTemplateColumns: '1fr 1fr',
            gap: '0.45rem',
            background: '#141924',
            padding: '0.28rem',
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
                  padding: '0.42rem 0.5rem',
                  borderRadius: '8px',
                  fontSize: '0.73rem',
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
      )}

      {/* Hero Balance Card */}
      <div className="finos-hero-card">
        <div className="finos-hero-top-row">
          <span className="finos-hero-eyebrow">{heroEyebrow}</span>
        </div>

        <div className="finos-hero-balance">₹{formatINR(balance)}</div>

        <div className="finos-hero-bottom-row">
          <span className="finos-hero-label">{personaConfig.heroCard.balanceLabel}</span>
          <span className="finos-hero-secondary">{heroSecondary}</span>
        </div>
      </div>

      {/* 2x2 Quick Actions Grid (Dynamically Ordered by Context Engine) */}
      <div className="finos-quick-grid">
        {orderedQuickActions.map((action) => (
          <button
            key={action.id}
            type="button"
            className="finos-quick-tile"
            onClick={() => onQuickAction(action)}
          >
            <div className="finos-quick-icon-wrap">
              <PersonaIcon name={action.icon} size={21} />
            </div>
            <span className="finos-quick-label">{action.label}</span>
          </button>
        ))}
      </div>

      {/* Contextual Insight Strip */}
      <div className="finos-insight-strip">
        <span className="finos-insight-spark">
          <Sparkles size={16} />
        </span>
        <span className="finos-insight-text">
          {primaryInsight?.message || personaConfig.primaryInsight.message}
        </span>
      </div>

      {/* Prominent Context Engine Summary Bar */}
      <button
        type="button"
        onClick={onOpenInspector}
        className="finos-module-card finos-row-between"
        style={{
          width: '100%',
          textAlign: 'left',
          padding: '0.78rem 0.95rem',
          borderColor: contextSource === 'backend' ? personaConfig.theme.accentBorder : '#4d3b14'
        }}
      >
        <div style={{ display: 'flex', alignItems: 'center', gap: '0.6rem', minWidth: 0 }}>
          <div
            className="finos-module-icon"
            style={{
              width: 32,
              height: 32,
              background: contextSource === 'backend' ? personaConfig.theme.accentSoft : '#291e0b',
              color: contextSource === 'backend' ? personaConfig.theme.accent : '#fbbf24'
            }}
          >
            <SlidersHorizontal size={15} />
          </div>
          <div style={{ minWidth: 0 }}>
            <div className="finos-item-title" style={{ display: 'flex', alignItems: 'center', gap: '0.45rem' }}>
              <span>Context Engine</span>
              <span
                style={{
                  fontSize: '0.68rem',
                  fontWeight: 700,
                  color: contextSource === 'backend' ? '#34d399' : '#fbbf24'
                }}
              >
                • {contextSource === 'backend' ? 'Live' : 'Offline Fallback'}
              </span>
            </div>
            <div className="finos-item-meta" style={{ whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
              {topModule
                ? `#1 Priority: ${topModule.title}${typeof topModuleScore === 'number' ? ` (${topModuleScore.toFixed(0)}/100)` : ''}`
                : 'Tap to inspect scoring weights & reasons'}
            </div>
          </div>
        </div>
        <span className="finos-text-link" style={{ flexShrink: 0, display: 'inline-flex', alignItems: 'center', gap: 2 }}>
          Inspect <ChevronRight size={14} />
        </span>
      </button>

      {/* Adaptive Persona Modules (Dynamically Ordered by Context Engine) */}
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
                    <ArrowUpRight size={14} style={{ color: '#94a3b8', flexShrink: 0 }} />
                  )}
                </button>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
}
