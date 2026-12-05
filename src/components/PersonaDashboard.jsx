import React, { useState, useEffect } from 'react';
import {
  Sparkles,
  ArrowUpRight,
  ArrowDownLeft,
  ChevronRight,
  Bot,
  ArrowRight,
  Wallet,
  Plus,
  ScanLine
} from 'lucide-react';
import { formatINR } from '../utils/mockData';
import { computeSavingsSummary } from '../utils/savingsModel';
import { finosApi } from '../services/finosApi';
import { fromPaise } from '../utils/money';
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

const SERVICE_TILE_PALETTES = [
  { bg: '#e5f8fe', color: '#009fd1' },
  { bg: '#e7f9f2', color: '#008755' },
  { bg: '#fff4e5', color: '#d97706' },
  { bg: '#eef2ff', color: '#002e6e' }
];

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
  onSelectMerchant,
  onOpenReceive,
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
  const [bannerIndex, setBannerIndex] = useState(0);
  const [aggregates, setAggregates] = useState(null);

  useEffect(() => {
    if (activeTab !== 'insights') return undefined;
    let active = true;
    finosApi
      .fetchAggregates(activeProfileId)
      .then((res) => {
        if (active) setAggregates(res);
      })
      .catch(() => {
        if (active) setAggregates(null);
      });
    return () => {
      active = false;
    };
  }, [activeTab, activeProfileId, forecastRefreshKey]);
  const recentTxns = transactions.slice(0, 4);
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

  const topModule = orderedModules[0];
  const heroEyebrow = studentMeta ? studentMeta.eyebrow : personaConfig.heroCard.eyebrow;
  const heroSecondary = studentMeta ? studentMeta.secondaryPill : personaConfig.heroCard.secondaryPill;

  const carouselSlides = [
    ...liveInsights.slice(0, 2).map((ins, i) => ({
      id: ins.id || `ins_${i}`,
      badge: i === 0 ? 'LIVE INSIGHT' : 'FORECAST',
      badgeAlt: i > 0,
      title: ins.title || 'Smart Context Signal',
      desc: ins.message,
      action: onOpenInsights
    })),
    {
      id: 'ai_helper_slide',
      badge: 'FINOS AI',
      badgeAlt: true,
      title: 'Check affordability before paying',
      desc: 'Ask the deterministic FinOS Assistant about cash flow, bills, or savings goals.',
      action: onOpenAssistant
    }
  ];

  const safeSlideIdx = bannerIndex % carouselSlides.length;
  const activeSlide = carouselSlides[safeSlideIdx];

  const frequentContacts = (personaConfig.merchants || []).slice(0, 6);

  const handleShortcutModule = (modId) => {
    if (typeof document === 'undefined') return;
    const el = document.getElementById(`finos-module-${modId}`);
    if (el) {
      el.scrollIntoView({ behavior: 'smooth', block: 'center' });
    }
  };

  if (activeTab === 'insights') {
    const completedDebits = (transactions || [])
      .filter((t) => t.type === 'debit' && (t.status === 'successful' || t.status === 'completed'))
      .reduce((s, t) => s + Number(t.amount || 0), 0);
    const completedCredits = (transactions || [])
      .filter((t) => t.type === 'credit' && (t.status === 'successful' || t.status === 'completed'))
      .reduce((s, t) => s + Number(t.amount || 0), 0);
    const savingsSummary = computeSavingsSummary(personaConfig.id, activeProfileId, moduleState);

    return (
      <div
        key={`${activeProfileId}-insights`}
        className="finos-dashboard-scroll finos-home-pad"
        style={{ paddingTop: '0.85rem', paddingBottom: '2rem' }}
      >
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

        {/* Cross-Space Total Summary */}
        <div
          className="finos-module-card"
          style={{
            padding: '0.85rem 0.95rem',
            display: 'grid',
            gridTemplateColumns: 'repeat(2, 1fr)',
            gap: '0.65rem'
          }}
        >
          <div>
            <div className="finos-item-meta" style={{ fontSize: '0.66rem' }}>Liquid Balance</div>
            <div className="finos-item-amount" style={{ fontSize: '0.92rem', color: '#00b9f1' }}>
              ₹{formatINR(balance)}
            </div>
          </div>
          <div>
            <div className="finos-item-meta" style={{ fontSize: '0.66rem' }}>Vault Savings ({savingsSummary.overallPct}%)</div>
            <div className="finos-item-amount" style={{ fontSize: '0.92rem', color: '#00b976' }}>
              ₹{formatINR(savingsSummary.totalSaved)}
            </div>
          </div>
          <div>
            <div className="finos-item-meta" style={{ fontSize: '0.66rem' }}>Total Spent</div>
            <div className="finos-item-amount" style={{ fontSize: '0.92rem' }}>
              ₹{formatINR(completedDebits)}
            </div>
          </div>
          <div>
            <div className="finos-item-meta" style={{ fontSize: '0.66rem' }}>Total Inflow</div>
            <div className="finos-item-amount" style={{ fontSize: '0.92rem', color: 'var(--surface-success-text)' }}>
              ₹{formatINR(completedCredits)}
            </div>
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

        {aggregates?.monthly?.length > 0 && (
          <section className="finos-module-card" style={{ padding: '0.85rem 0.95rem' }}>
            <div className="finos-row-between" style={{ marginBottom: '0.45rem' }}>
              <span className="finos-item-title">Pre-Aggregated Monthly Ledger (PostgreSQL)</span>
              <span className="finos-status-tag approved">{aggregates.monthly[0].monthKey}</span>
            </div>
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: '0.45rem' }}>
              <div>
                <div className="finos-item-meta" style={{ fontSize: '0.66rem' }}>Txns</div>
                <div className="finos-item-amount" style={{ fontSize: '0.84rem' }}>{aggregates.monthly[0].txnCount}</div>
              </div>
              <div>
                <div className="finos-item-meta" style={{ fontSize: '0.66rem' }}>Monthly Debit</div>
                <div className="finos-item-amount" style={{ fontSize: '0.84rem' }}>₹{formatINR(fromPaise(aggregates.monthly[0].totalDebitPaise))}</div>
              </div>
              <div>
                <div className="finos-item-meta" style={{ fontSize: '0.66rem' }}>Monthly Credit</div>
                <div className="finos-item-amount" style={{ fontSize: '0.84rem', color: 'var(--surface-success-text)' }}>₹{formatINR(fromPaise(aggregates.monthly[0].totalCreditPaise))}</div>
              </div>
            </div>
          </section>
        )}

        <FinancialAlertsSection
          profileId={activeProfileId}
          personaConfig={personaConfig}
          refreshKey={forecastRefreshKey}
        />

        <div className="finos-sub-list">
          {liveInsights.map((ins) => (
            <div key={ins.id} className="finos-module-card" style={{ padding: '0.9rem 1rem' }}>
              <div className="finos-row-between" style={{ marginBottom: '0.3rem', gap: '0.5rem' }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: '0.45rem', minWidth: 0 }}>
                  <Sparkles size={15} style={{ color: '#00b9f1', flexShrink: 0 }} />
                  <span className="finos-item-title">{ins.title}</span>
                </div>
                {ins.metric && (
                  <span className="finos-item-amount" style={{ color: '#00b9f1', fontSize: '0.82rem', flexShrink: 0 }}>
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
      {/* Midnight Blue Top Hero Header Band */}
      <div className="finos-paytm-hero-band">
        {personaConfig.id === 'student' && (
          <div className="finos-student-toggle-bar">
            {Object.values(STUDENT_DEMO_PROFILES).map((sp) => {
              const isSelected = activeProfileId === sp.profileId;
              return (
                <button
                  key={sp.profileId}
                  type="button"
                  className={`finos-student-toggle-btn ${isSelected ? 'active' : ''}`}
                  onClick={() => onSelectStudentProfile(sp.profileId)}
                >
                  {sp.label}
                </button>
              );
            })}
          </div>
        )}

        <div className="finos-hero-top-row">
          <div>
            <span className="finos-hero-eyebrow">{heroEyebrow}</span>
            <div className="finos-hero-balance">₹{formatINR(balance)}</div>
            <span className="finos-hero-label">{personaConfig.heroCard.balanceLabel}</span>
          </div>
          <div className="finos-hero-right-col">
            <button
              type="button"
              className="finos-hero-cta-btn"
              onClick={onStartScan || (() => onQuickAction(orderedQuickActions[0]))}
            >
              <ScanLine size={15} />
              <span>Pay now</span>
            </button>
            <span className="finos-hero-secondary">{heroSecondary}</span>
          </div>
        </div>
      </div>

      {/* Overlapping 4-Action Quick Transfer Card */}
      <section className="finos-hero-actions-card" aria-label="Quick Money Transfers">
        <div className="finos-upi-section-head" style={{ marginBottom: '0.65rem' }}>
          <h2>Money Transfers</h2>
          <button
            type="button"
            className="finos-view-all-link"
            onClick={onOpenInspector}
            title="Inspect live profile priorities"
          >
            <span>{topModule ? topModule.title : 'Priorities'}</span>
            <ChevronRight size={14} />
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
              <span className={`finos-circle-icon ${idx === 0 ? 'primary-cyan' : ''}`}>
                <PersonaIcon name={action.icon} size={21} />
                {action.badge && (
                  <span className="finos-micro-badge">{action.badge}</span>
                )}
              </span>
              <span className="finos-circle-label">{action.label}</span>
            </button>
          ))}
        </div>
      </section>

      <div className="finos-home-pad">
        {/* FinOS Wallet & UPI Lite Strip */}
        <section className="finos-wallet-strip" aria-label="FinOS Wallet and UPI Lite">
          <div className="finos-wallet-left">
            <div className="finos-wallet-icon">
              <Wallet size={18} />
            </div>
            <div>
              <span className="finos-wallet-label">{personaConfig.profile.bankName}</span>
              <span className="finos-wallet-bal">₹{formatINR(balance)}</span>
            </div>
          </div>
          <button
            type="button"
            className="finos-wallet-add-btn"
            onClick={onOpenReceive}
          >
            <Plus size={14} />
            <span>Add Money</span>
          </button>
        </section>

        {/* Horizontal Promo & Intelligence Banner Carousel */}
        {activeSlide && (
          <section className="finos-carousel-card" aria-label="FinOS Insights Highlights">
            <button
              type="button"
              className={`finos-carousel-slide ${activeSlide.badgeAlt ? 'alt' : ''}`}
              onClick={activeSlide.action}
            >
              <div style={{ minWidth: 0 }}>
                <span className={`finos-carousel-tag ${activeSlide.badgeAlt ? 'cyan' : ''}`}>
                  {activeSlide.badge}
                </span>
                <div className="finos-carousel-title">{activeSlide.title}</div>
                <div className="finos-carousel-desc">{activeSlide.desc}</div>
              </div>
              <ArrowRight size={18} style={{ flexShrink: 0, opacity: 0.9 }} />
            </button>

            <div className="finos-carousel-dots" role="tablist" aria-label="Banner slides">
              {carouselSlides.map((slide, idx) => (
                <button
                  key={slide.id}
                  type="button"
                  className={`finos-carousel-dot ${idx === safeSlideIdx ? 'active' : ''}`}
                  onClick={() => setBannerIndex(idx)}
                  aria-label={`Show highlight ${idx + 1}`}
                  aria-selected={idx === safeSlideIdx}
                />
              ))}
            </div>
          </section>
        )}

        {/* Signature 4xN Service Grid Card */}
        <section className="finos-service-card">
          <div className="finos-upi-section-head">
            <h2>Utilities &amp; Shortcuts</h2>
            <button
              type="button"
              className="finos-view-all-link"
              onClick={onOpenInsights}
            >
              <span>View All</span>
              <ChevronRight size={14} />
            </button>
          </div>

          <div className="finos-tile-actions-grid">
            {orderedModules.slice(0, 4).map((mod, idx) => {
              const palette = SERVICE_TILE_PALETTES[idx % SERVICE_TILE_PALETTES.length];
              return (
                <button
                  key={mod.id}
                  type="button"
                  className="finos-tile-action-item"
                  onClick={() => handleShortcutModule(mod.id)}
                >
                  <span
                    className="finos-service-icon-box"
                    style={{
                      '--tile-bg': palette.bg,
                      '--tile-color': palette.color
                    }}
                  >
                    <PersonaIcon name={mod.icon} size={20} />
                    {idx === 0 && <span className="finos-micro-badge">TOP</span>}
                  </span>
                  <span className="finos-circle-label">{mod.title}</span>
                </button>
              );
            })}
          </div>
        </section>

        {/* Recent & Frequent Contacts / Billers Bubble Strip */}
        {frequentContacts.length > 0 && (
          <section className="finos-service-card">
            <div className="finos-upi-section-head">
              <h2>People &amp; Billers</h2>
              <button
                type="button"
                className="finos-view-all-link"
                onClick={onStartScan}
              >
                <span>Pay Any</span>
                <ChevronRight size={14} />
              </button>
            </div>

            <div className="finos-bubbles-row">
              {frequentContacts.map((merchant) => (
                <button
                  key={merchant.id}
                  type="button"
                  className="finos-bubble-item"
                  onClick={() => (onSelectMerchant ? onSelectMerchant(merchant) : onStartScan())}
                  title={`Pay ${merchant.name}`}
                >
                  <span
                    className="finos-bubble-avatar-wrap"
                    style={{ background: merchant.avatarBg || '#002e6e' }}
                  >
                    {merchant.initial || merchant.name?.charAt(0) || 'M'}
                    <span className="finos-bubble-subbadge">₹</span>
                  </span>
                  <span className="finos-bubble-name">{merchant.name}</span>
                </button>
              ))}
            </div>
          </section>
        )}

        {/* AI Assistant & Forecast Strip */}
        <div className="finos-more-strip-row">
          <button
            type="button"
            className="finos-more-strip-info"
            onClick={onOpenAssistant}
          >
            <span>Ask FinOS Assistant about balance &amp; goals</span>
            <Bot size={16} style={{ color: '#00b9f1', flexShrink: 0 }} />
          </button>
          <button
            type="button"
            className="finos-more-strip-btn"
            onClick={onOpenInsights}
          >
            <span>Forecast</span>
            <ArrowRight size={13} />
          </button>
        </div>

        {/* Adaptive Persona Modules */}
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

        {/* Recent Activity Passbook Card */}
        <section className="finos-service-card">
          <div className="finos-section-title-row">
            <h3 className="finos-section-title">Recent Activity</h3>
            <button type="button" className="finos-view-all-link" onClick={onOpenActivity}>
              <span>View all</span>
              <ChevronRight size={14} />
            </button>
          </div>

          {recentTxns.length === 0 ? (
            <div className="finos-sub-item" style={{ textAlign: 'center', padding: '1rem' }}>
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
                      style={{ background: txn.merchant?.avatarBg || '#002e6e' }}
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
                      <ArrowDownLeft size={14} style={{ color: '#00b976', flexShrink: 0 }} />
                    ) : (
                      <ArrowUpRight size={14} style={{ color: 'var(--finos-text-muted)', flexShrink: 0 }} />
                    )}
                  </button>
                );
              })}
            </div>
          )}
        </section>
      </div>
    </div>
  );
}
