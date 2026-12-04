import React, { useState, useMemo } from 'react';
import { Sparkles, ChevronRight, ArrowUpRight, ArrowDownLeft, History } from 'lucide-react';
import { formatINR } from '../utils/mockData';
import { formatTxnDateTime, STATUS_META } from '../utils/transactionModel';

function filterTransactionsForSpace(transactions, space) {
  return (transactions || []).filter((t) => {
    const cat = String(t.category || '').toLowerCase();
    const ent = String(t.entityId || t.entityType || 'personal').toLowerCase();
    if (space === 'business') {
      return ent === 'business' || cat.includes('supplier') || cat.includes('sales') || cat.includes('inventory');
    }
    if (space === 'investments') {
      return cat.includes('invest') || cat.includes('sip') || ent === 'internal_transfer';
    }
    if (space === 'savings') {
      return cat.includes('saving') || cat.includes('goal');
    }
    if (space === 'family') {
      return cat.includes('family') || cat.includes('allowance') || cat.includes('child');
    }
    // personal
    return ent === 'personal' && !cat.includes('family') && !cat.includes('allowance');
  });
}

function buildSpaceInsights(space, spaceTxns, balance, extraMeta = {}) {
  const debits = spaceTxns
    .filter((t) => t.type === 'debit' && (t.status === 'successful' || t.status === 'completed'))
    .reduce((s, t) => s + Number(t.amount || 0), 0);

  if (space === 'personal') {
    const travel = spaceTxns
      .filter((t) => /travel|fuel|metro|cab/i.test(t.category || ''))
      .reduce((s, t) => s + Number(t.amount || 0), 0);
    const recharge = spaceTxns
      .filter((t) => /recharge|broadband|bill/i.test(t.category || ''))
      .reduce((s, t) => s + Number(t.amount || 0), 0);
    const groceries = spaceTxns
      .filter((t) => /grocer/i.test(t.category || ''))
      .reduce((s, t) => s + Number(t.amount || 0), 0);

    const parts = [];
    if (travel > 0) parts.push(`Travel ₹${formatINR(travel)}`);
    if (recharge > 0) parts.push(`Recharge ₹${formatINR(recharge)}`);
    if (groceries > 0) parts.push(`Groceries ₹${formatINR(groceries)}`);
    return [
      {
        title: 'Personal Spend Summary',
        metric: `₹${formatINR(debits)}`,
        message:
          parts.length > 0
            ? `Top categories: ${parts.join(' · ')}.`
            : `Personal balance stands at ₹${formatINR(balance)}.`
      }
    ];
  }

  if (space === 'savings') {
    return [
      {
        title: 'Savings Velocity',
        metric: `₹${formatINR(extraMeta.totalSaved || 0)}`,
        message: `Total progress across your personal goals. Liquid balance: ₹${formatINR(balance)}.`
      }
    ];
  }

  if (space === 'investments') {
    const sipTotal = spaceTxns.reduce((s, t) => s + Number(t.amount || 0), 0);
    return [
      {
        title: 'SIP & Wealth Insight',
        metric: `₹${formatINR(extraMeta.portfolioValue || 428000)}`,
        message: `Recent SIP contributions: ₹${formatINR(sipTotal)}. Consistent investing compounds long-term returns.`
      }
    ];
  }

  if (space === 'family') {
    return [
      {
        title: 'Neo4j Household Insight',
        metric: `₹${formatINR(extraMeta.monthlyAllowance || 0)}/mo`,
        message: `${extraMeta.memberCount || 0} linked family nodes in Neo4j. Monthly allowance commitment tracked.`
      }
    ];
  }

  if (space === 'business') {
    const payable = extraMeta.totalPayable || 0;
    const receivable = extraMeta.totalReceivable || 0;
    return [
      {
        title: 'Business Graph Cash Position',
        metric: receivable >= payable ? `+₹${formatINR(receivable - payable)}` : `-₹${formatINR(payable - receivable)}`,
        message: `Receivables ₹${formatINR(receivable)} vs Supplier Payables ₹${formatINR(payable)} in Neo4j.`
      }
    ];
  }

  return [];
}

export default function SpaceInsightsAndHistory({
  space,
  spaceLabel,
  transactions = [],
  balance = 0,
  extraMeta = {},
  onOpenTotalInsights,
  onOpenTotalHistory
}) {
  const [historyScope, setHistoryScope] = useState('space'); // 'space' | 'total'

  const spaceTxns = useMemo(
    () => filterTransactionsForSpace(transactions, space),
    [transactions, space]
  );

  const insights = useMemo(
    () => buildSpaceInsights(space, spaceTxns, balance, extraMeta),
    [space, spaceTxns, balance, extraMeta]
  );

  const displayedTxns = (historyScope === 'total' ? transactions : spaceTxns).slice(0, 5);

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '0.85rem', marginTop: '0.35rem' }}>
      {/* Space-Specific Insights + Link to Total Insights */}
      <section className="finos-module-card" style={{ padding: '0.85rem 0.9rem' }}>
        <div className="finos-row-between" style={{ marginBottom: '0.5rem' }}>
          <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6, fontSize: '0.84rem', fontWeight: 700, color: 'var(--finos-text)' }}>
            <Sparkles size={14} style={{ color: '#00b9f1' }} />
            <span>{spaceLabel} Insights</span>
          </span>
          {onOpenTotalInsights && (
            <button type="button" className="finos-text-link" onClick={onOpenTotalInsights}>
              Total Insights <ChevronRight size={12} style={{ verticalAlign: 'middle' }} />
            </button>
          )}
        </div>
        {insights.map((ins, i) => (
          <div key={i}>
            <div className="finos-row-between" style={{ marginBottom: '0.2rem' }}>
              <span style={{ fontSize: '0.78rem', fontWeight: 600, color: 'var(--finos-text)' }}>{ins.title}</span>
              <strong style={{ fontSize: '0.8rem', color: '#00b9f1', fontVariantNumeric: 'tabular-nums' }}>{ins.metric}</strong>
            </div>
            <p className="finos-item-meta" style={{ lineHeight: 1.4 }}>{ins.message}</p>
          </div>
        ))}
      </section>

      {/* Space History + Inline Total History Toggle */}
      <section>
        <div className="finos-row-between" style={{ marginBottom: '0.5rem' }}>
          <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6, fontSize: '0.86rem', fontWeight: 700, color: 'var(--finos-text)' }}>
            <History size={14} style={{ color: '#00b9f1' }} />
            <span>Activity</span>
          </span>

          <div style={{ display: 'flex', alignItems: 'center', gap: '0.45rem' }}>
            <div
              style={{
                display: 'inline-flex',
                background: 'var(--finos-card)',
                border: '1px solid var(--finos-border)',
                borderRadius: '8px',
                padding: '2px'
              }}
            >
              <button
                type="button"
                onClick={() => setHistoryScope('space')}
                style={{
                  padding: '0.22rem 0.55rem',
                  borderRadius: '6px',
                  fontSize: '0.7rem',
                  fontWeight: 600,
                  background: historyScope === 'space' ? '#00b9f1' : 'transparent',
                  color: historyScope === 'space' ? '#ffffff' : 'var(--finos-text-muted)'
                }}
              >
                {spaceLabel}
              </button>
              <button
                type="button"
                onClick={() => setHistoryScope('total')}
                style={{
                  padding: '0.22rem 0.55rem',
                  borderRadius: '6px',
                  fontSize: '0.7rem',
                  fontWeight: 600,
                  background: historyScope === 'total' ? '#00b9f1' : 'transparent',
                  color: historyScope === 'total' ? '#ffffff' : 'var(--finos-text-muted)'
                }}
              >
                Total History
              </button>
            </div>
            {onOpenTotalHistory && (
              <button type="button" className="finos-text-link" onClick={onOpenTotalHistory}>
                All
              </button>
            )}
          </div>
        </div>

        {displayedTxns.length === 0 ? (
          <div className="finos-module-card" style={{ textAlign: 'center', padding: '0.85rem' }}>
            <p className="finos-item-meta">No {historyScope === 'space' ? spaceLabel.toLowerCase() : ''} transactions yet.</p>
          </div>
        ) : (
          <div className="finos-sub-list">
            {displayedTxns.map((txn) => {
              const isCredit = txn.type === 'credit';
              const statusInfo = STATUS_META[txn.status] || STATUS_META.successful;
              return (
                <button
                  key={txn.txnId}
                  type="button"
                  onClick={onOpenTotalHistory}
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
                      {txn.category} · {formatTxnDateTime(txn.timestamp)} ·{' '}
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
  );
}
