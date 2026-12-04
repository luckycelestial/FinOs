import React from 'react';
import { Sparkles, ArrowUpRight, ArrowDownLeft, ChevronRight } from 'lucide-react';
import { formatINR } from '../utils/mockData';
import { PersonaIcon } from '../utils/iconMap';
import DynamicPersonaModules from './DynamicPersonaModules';

export default function PersonaDashboard({
  personaConfig,
  balance,
  transactions,
  activeTab,
  moduleState,
  highlightedModuleId,
  onQuickAction,
  onTriggerPayment,
  onBoostGoal,
  onResolveApproval,
  onRequestApproval,
  onCollectInvoice,
  onOpenActivity
}) {
  const recentTxns = transactions.slice(0, 3);

  // Compute dynamic primary insight message if relevant state changed
  const getLiveInsightMessage = () => {
    if (personaConfig.id === 'business') {
      const collected = moduleState.collectedInvoices || {};
      const allCollected = collected['INV-204'] && collected['INV-209'];
      if (allCollected) {
        return 'Receivables collected! Next week cash-flow buffer is now healthy.';
      }
    }
    if (personaConfig.id === 'parent') {
      const statuses = moduleState.approvalStatuses || {};
      const pendingCount = ['cap_art', 'cap_books'].filter(
        (id) => (statuses[id] || 'pending') === 'pending'
      ).length;
      if (pendingCount === 0) {
        return 'All child purchase requests have been reviewed.';
      }
      return `${pendingCount} child purchase request${pendingCount > 1 ? 's' : ''} need${pendingCount === 1 ? 's' : ''} approval.`;
    }
    return personaConfig.primaryInsight.message;
  };

  if (activeTab === 'insights') {
    return (
      <div key={`${personaConfig.id}-insights`} className="finos-dashboard-scroll">
        <div className="finos-section-title-row">
          <h2 className="finos-section-title">Contextual Insights • {personaConfig.label}</h2>
        </div>

        <div className="finos-sub-list">
          {personaConfig.insights.map((ins) => (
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
          modules={personaConfig.modules}
          balance={balance}
          transactions={transactions}
          moduleState={moduleState}
          highlightedModuleId={highlightedModuleId}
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
    <div key={`${personaConfig.id}-home`} className="finos-dashboard-scroll">
      {/* Hero Balance Card */}
      <div className="finos-hero-card">
        <div className="finos-hero-top-row">
          <span className="finos-hero-eyebrow">{personaConfig.heroCard.eyebrow}</span>
        </div>

        <div className="finos-hero-balance">₹{formatINR(balance)}</div>

        <div className="finos-hero-bottom-row">
          <span className="finos-hero-label">{personaConfig.heroCard.balanceLabel}</span>
          <span className="finos-hero-secondary">{personaConfig.heroCard.secondaryPill}</span>
        </div>
      </div>

      {/* 2x2 Quick Actions Grid */}
      <div className="finos-quick-grid">
        {personaConfig.quickActions.map((action) => (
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
        <span className="finos-insight-text">{getLiveInsightMessage()}</span>
      </div>

      {/* Adaptive Persona Modules */}
      <DynamicPersonaModules
        personaConfig={personaConfig}
        modules={personaConfig.modules}
        balance={balance}
        transactions={transactions}
        moduleState={moduleState}
        highlightedModuleId={highlightedModuleId}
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
            <p className="finos-item-meta">No transactions yet in this persona.</p>
          </div>
        ) : (
          <div className="finos-sub-list">
            {recentTxns.map((txn) => {
              const isCredit = txn.type === 'credit';
              return (
                <div key={txn.txnId} className="finos-txn-row">
                  <div
                    className="finos-txn-avatar"
                    style={{ background: txn.merchant?.avatarBg || personaConfig.theme.heroGradient }}
                  >
                    {txn.merchant?.initial || txn.merchant?.name?.charAt(0) || 'M'}
                  </div>
                  <div className="finos-txn-info">
                    <div className="finos-txn-name">{txn.merchant?.name || 'UPI Transfer'}</div>
                    <div className="finos-txn-sub">
                      {txn.timestamp}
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
                </div>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
}
