import React from 'react';
import {
  ArrowUpRight,
  Check,
  X,
  Plus,
  Send,
  AlertTriangle,
  CheckCircle2,
  Pin
} from 'lucide-react';
import { formatINR } from '../utils/mockData';
import { fromPaise } from '../utils/money';
import { PersonaIcon } from '../utils/iconMap';

export default function DynamicPersonaModules({
  personaConfig,
  modules,
  balance,
  transactions,
  moduleState,
  highlightedModuleId,
  profileOverrides,
  rankingExplanations,
  approvals = [],
  showRankingMeta = true,
  onTogglePin,
  onTriggerPayment,
  onBoostGoal,
  onResolveApproval,
  onRequestApproval,
  onCollectInvoice
}) {
  // Compute dynamic spending only from successful debit transactions in current session
  const sessionDebits = transactions
    .filter((t) => {
      const s = t.status || 'successful';
      return t.type === 'debit' && !t.idSeeded && (s === 'successful' || s === 'completed');
    })
    .reduce((sum, t) => sum + Number(t.amount || 0), 0);

  const renderModuleContent = (mod) => {
    const { type, data } = mod;

    switch (type) {
      case 'spending_limit': {
        const spent = Math.min(data.limit, data.baseSpent + sessionDebits);
        const pct = Math.min(100, Math.round((spent / data.limit) * 100));
        const remaining = Math.max(0, data.limit - spent);
        return (
          <div>
            <div className="finos-row-between">
              <span className="finos-item-meta">
                Spent ₹{formatINR(spent)} of ₹{formatINR(data.limit)}
              </span>
              <span className="finos-item-amount">₹{formatINR(remaining)} left</span>
            </div>
            <div className="finos-progress-track">
              <div
                className={`finos-progress-fill ${pct > 85 ? 'danger' : pct > 65 ? 'warn' : ''}`}
                style={{ width: `${pct}%` }}
              />
            </div>
            <div className="finos-row-between" style={{ marginTop: '0.35rem' }}>
              <span className="finos-item-meta">
                Purchases above ₹{data.approvalThreshold} trigger Parental Approval
              </span>
              <span className="finos-status-tag approved">{pct}% used</span>
            </div>
          </div>
        );
      }

      case 'savings_goals': {
        const boosts = moduleState.goalBoosts || {};
        return (
          <div className="finos-sub-list">
            {data.goals.map((goal) => {
              const saved = Math.min(goal.target, goal.saved + (boosts[goal.id] || 0));
              const pct = Math.min(100, Math.round((saved / goal.target) * 100));
              const isComplete = saved >= goal.target;
              return (
                <div key={goal.id} className="finos-sub-item">
                  <div className="finos-row-between">
                    <div>
                      <div className="finos-item-title">{goal.title}</div>
                      <div className="finos-item-meta">
                        ₹{formatINR(saved)} / ₹{formatINR(goal.target)} ({pct}%)
                      </div>
                    </div>
                    <button
                      type="button"
                      className="finos-action-pill"
                      disabled={isComplete || balance < goal.boostAmount}
                      onClick={() => onBoostGoal(goal)}
                    >
                      <Plus size={12} />
                      <span>{isComplete ? 'Reached' : `Boost ₹${goal.boostAmount}`}</span>
                    </button>
                  </div>
                  <div className="finos-progress-track">
                    <div className="finos-progress-fill" style={{ width: `${pct}%` }} />
                  </div>
                </div>
              );
            })}
          </div>
        );
      }

      case 'parental_approvals': {
        const statuses = moduleState.approvalStatuses || {};
        const extraReqs = moduleState.teenExtraRequests || [];
        const fallbackReqs = [...extraReqs, ...data.requests].map((r) => ({
          ...r,
          requestId: r.id,
          amountPaise: r.amount * 100,
          merchantObj: { name: r.merchant, upiId: 'hobbydemo@mock', category: 'Books' },
          status: statuses[r.id] || r.status
        }));

        const list =
          approvals.length > 0
            ? approvals.map((a) => ({
                id: a.requestId,
                requestId: a.requestId,
                item: a.note || a.merchant.name,
                merchant: a.merchant.name,
                merchantObj: a.merchant,
                amount: fromPaise(a.amountPaise),
                amountPaise: a.amountPaise,
                paymentIntentId: a.paymentIntentId,
                status: a.status,
                requestedAt: new Date(a.createdAt).toLocaleTimeString('en-IN', {
                  hour: '2-digit',
                  minute: '2-digit'
                }),
                rawApproval: a
              }))
            : fallbackReqs;

        return (
          <div className="finos-sub-list">
            {list.map((req) => (
              <div key={req.id} className="finos-sub-item finos-row-between">
                <div>
                  <div className="finos-item-title">{req.item}</div>
                  <div className="finos-item-meta">
                    {req.merchant} • ₹{formatINR(req.amount)} • {req.requestedAt}
                  </div>
                </div>
                <div style={{ display: 'flex', alignItems: 'center', gap: '0.4rem' }}>
                  <span className={`finos-status-tag ${req.status}`}>{req.status}</span>
                  {req.status === 'approved' && (
                    <button
                      type="button"
                      className="finos-action-pill"
                      onClick={() =>
                        onTriggerPayment({
                          id: req.id,
                          name: req.merchant,
                          upiId: req.merchantObj?.upiId || 'hobbydemo@mock',
                          category: req.merchantObj?.category || 'Approved Purchase',
                          amount: req.amount,
                          note: req.item,
                          initial: req.merchant.charAt(0),
                          boundApproval: req.rawApproval || {
                            requestId: req.requestId,
                            paymentIntentId: req.paymentIntentId || `intent_${req.id}`,
                            amountPaise: req.amountPaise
                          }
                        })
                      }
                    >
                      <span>Pay</span>
                      <ArrowUpRight size={12} />
                    </button>
                  )}
                </div>
              </div>
            ))}
            <button
              type="button"
              className="finos-action-pill"
              style={{ alignSelf: 'flex-start', marginTop: '0.2rem' }}
              onClick={() => onRequestApproval('Headset Stand & Cable', 580)}
            >
              <Send size={12} />
              <span>Request Approval for ₹580 Item</span>
            </button>
          </div>
        );
      }

      case 'split_bills': {
        const settledMap = moduleState.settledSplits || {};
        const overrideSettled = new Set(profileOverrides?.settledSplitIds || []);
        const createdSplits = (moduleState.createdSplits || []).map((cs) => ({
          id: cs.id,
          title: `${cs.merchantName} (Split)`,
          withWhom: cs.participants?.length ? cs.participants.join(', ') : `${cs.splitCount} people`,
          totalBill: cs.totalAmount,
          yourShare: cs.perPersonAmount,
          upiId: 'split.settle@mock'
        }));
        const allSplits = [...createdSplits, ...(data.splits || [])];
        return (
          <div className="finos-sub-list">
            {allSplits.map((split) => {
              const isSettled = Boolean(settledMap[split.id]) || overrideSettled.has(split.id);
              return (
                <div key={split.id} className="finos-sub-item finos-row-between">
                  <div>
                    <div className="finos-item-title">{split.title}</div>
                    <div className="finos-item-meta">
                      {split.withWhom} • Total ₹{split.totalBill}
                    </div>
                  </div>
                  {isSettled ? (
                    <span className="finos-status-tag settled">Settled</span>
                  ) : (
                    <button
                      type="button"
                      className="finos-action-pill"
                      onClick={() =>
                        onTriggerPayment({
                          id: split.id,
                          name: split.title,
                          upiId: split.upiId,
                          category: 'Bill Split Settlement',
                          amount: split.yourShare,
                          note: `Split share: ${split.title}`,
                          initial: split.title.charAt(0),
                          splitId: split.id
                        })
                      }
                    >
                      <span>Pay ₹{split.yourShare}</span>
                      <ArrowUpRight size={12} />
                    </button>
                  )}
                </div>
              );
            })}
          </div>
        );
      }

      case 'budget_tracker': {
        const foodDebits = transactions
          .filter(
            (t) =>
              t.type === 'debit' &&
              !t.idSeeded &&
              ((t.status || 'successful') === 'successful' || t.status === 'completed') &&
              /food|canteen|cafeteria|catering/i.test(`${t.category || ''} ${t.merchant?.name || ''}`)
          )
          .reduce((sum, t) => sum + Number(t.amount || 0), 0);
        const baseSpent = profileOverrides?.foodBudget?.baseSpent ?? data.baseSpent;
        const budget = profileOverrides?.foodBudget?.budget ?? data.budget;
        const spent = baseSpent + foodDebits;
        const pct = Math.min(100, Math.round((spent / budget) * 100));
        const left = Math.max(0, budget - spent);

        return (
          <div>
            <div className="finos-row-between">
              <span className="finos-item-meta">
                Spent ₹{formatINR(spent)} of ₹{formatINR(budget)}
              </span>
              <span className="finos-item-amount">₹{formatINR(left)} left</span>
            </div>
            <div className="finos-progress-track">
              <div
                className={`finos-progress-fill ${pct > 85 ? 'danger' : pct > 70 ? 'warn' : ''}`}
                style={{ width: `${pct}%` }}
              />
            </div>
            <div className="finos-item-meta">
              Dining & canteen tracking updates automatically after food payments.
            </div>
          </div>
        );
      }

      case 'travel_pass': {
        const travelDebits = transactions
          .filter(
            (t) =>
              t.type === 'debit' &&
              !t.idSeeded &&
              ((t.status || 'successful') === 'successful' || t.status === 'completed') &&
              /travel|metro|fuel|transport/i.test(`${t.category || ''} ${t.merchant?.name || ''}`)
          )
          .reduce((sum, t) => sum + Number(t.amount || 0), 0);
        const travelSpent = (profileOverrides?.travelPass?.travelSpent ?? data.travelSpent) + travelDebits;
        const monthlyTravelCap = profileOverrides?.travelPass?.monthlyTravelCap ?? data.monthlyTravelCap;
        const metroBalance = (profileOverrides?.travelPass?.metroBalance ?? data.metroBalance) + travelDebits;
        const pct = Math.min(100, Math.round((travelSpent / monthlyTravelCap) * 100));
        return (
          <div className="finos-sub-list">
            <div className="finos-sub-item finos-row-between">
              <div>
                <div className="finos-item-title">City Metro Smart Card (₹{metroBalance})</div>
                <div className="finos-item-meta">
                  ₹{travelSpent} / ₹{monthlyTravelCap} monthly commute cap
                </div>
              </div>
              <button
                type="button"
                className="finos-action-pill"
                onClick={() =>
                  onTriggerPayment({
                    id: 'metro_topup',
                    name: 'City Metro Smart Pass',
                    upiId: 'metrotransit@mock',
                    category: 'Campus Travel',
                    amount: 200,
                    note: 'Metro pass top-up',
                    initial: 'M'
                  })
                }
              >
                <span>Top up ₹200</span>
                <ArrowUpRight size={12} />
              </button>
            </div>
            <div className="finos-progress-track">
              <div className="finos-progress-fill" style={{ width: `${pct}%` }} />
            </div>
            <div className="finos-item-meta">{data.pocketMoneyGoal}</div>
          </div>
        );
      }

      case 'salary_cashflow': {
        const completedCredits = transactions
          .filter((t) => t.type === 'credit' && ((t.status || 'successful') === 'successful' || t.status === 'completed'))
          .reduce((s, t) => s + Number(t.amount || 0), 0);
        const monthlyInflow = completedCredits > 0 ? Math.max(data.monthlySalary, completedCredits) : data.monthlySalary;

        const needsSpent = transactions
          .filter((t) => t.type === 'debit' && /rent|emi|grocer|utility|bill|food/i.test(`${t.category || ''}`))
          .reduce((s, t) => s + Number(t.amount || 0), 0);
        const savingsSpent = transactions
          .filter((t) => /saving|invest|sip/i.test(`${t.category || ''}`))
          .reduce((s, t) => s + Number(t.amount || 0), 0);
        const wantsSpent = transactions
          .filter((t) => t.type === 'debit' && !/rent|emi|grocer|utility|bill|food|saving|invest|sip/i.test(`${t.category || ''}`))
          .reduce((s, t) => s + Number(t.amount || 0), 0);

        const allocations =
          needsSpent + savingsSpent + wantsSpent > 0
            ? [
                { label: 'Needs & Bills', amount: Math.max(1, needsSpent), color: '#002e6e' },
                { label: 'Savings & SIPs', amount: Math.max(1, savingsSpent), color: '#00b976' },
                { label: 'Wants & Other', amount: Math.max(1, wantsSpent), color: '#00b9f1' }
              ]
            : data.allocations;
        const allocTotal = allocations.reduce((s, a) => s + a.amount, 0) || 1;

        return (
          <div className="finos-sub-list">
            <div className="finos-row-between" style={{ marginBottom: '0.25rem' }}>
              <span className="finos-item-meta">Tracked Monthly Inflow</span>
              <span className="finos-item-amount">₹{formatINR(monthlyInflow)}</span>
            </div>
            <div style={{ display: 'flex', height: 10, borderRadius: 999, overflow: 'hidden', gap: 2 }}>
              {allocations.map((alloc) => (
                <div
                  key={alloc.label}
                  style={{
                    width: `${Math.max(6, Math.round((alloc.amount / allocTotal) * 100))}%`,
                    background: alloc.color
                  }}
                  title={`${alloc.label}: ₹${formatINR(alloc.amount)}`}
                />
              ))}
            </div>
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.65rem', marginTop: '0.2rem' }}>
              {allocations.map((alloc) => (
                <span key={alloc.label} className="finos-item-meta" style={{ display: 'inline-flex', alignItems: 'center', gap: 5 }}>
                  <span style={{ width: 7, height: 7, borderRadius: '50%', background: alloc.color }} />
                  {alloc.label}: ₹{formatINR(alloc.amount)}
                </span>
              ))}
            </div>
            <div className="finos-sub-item finos-row-between" style={{ marginTop: '0.25rem' }}>
              <div>
                <div className="finos-item-title">Apartment Rent</div>
                <div className="finos-item-meta">Skyline Residency • Due 5th</div>
              </div>
              <button
                type="button"
                className="finos-action-pill"
                onClick={() =>
                  onTriggerPayment({
                    id: 'pro_rent',
                    name: 'Skyline Residency Rent',
                    upiId: data.rentUpi,
                    category: 'Monthly Rent',
                    amount: data.rentAmount,
                    note: 'Monthly apartment rent',
                    initial: 'S'
                  })
                }
              >
                <span>Pay ₹{formatINR(data.rentAmount)}</span>
                <ArrowUpRight size={12} />
              </button>
            </div>
          </div>
        );
      }

      case 'investments': {
        const sipAdditions = moduleState.sipAdditions || {};
        const txnSipTotal = transactions
          .filter((t) => /sip|invest/i.test(`${t.category || ''} ${t.merchant?.name || ''}`) && !t.idSeeded)
          .reduce((s, t) => s + Number(t.amount || 0), 0);
        const totalPortfolio = data.funds.reduce(
          (s, f) => s + Number(f.value || 0) + Number(sipAdditions[f.id] || 0),
          0
        ) + (Object.keys(sipAdditions).length === 0 ? txnSipTotal : 0);

        return (
          <div className="finos-sub-list">
            <div className="finos-row-between">
              <span className="finos-item-meta">Portfolio Value: ₹{formatINR(totalPortfolio)}</span>
              <span className="finos-status-tag approved">{data.gainPercent} XIRR</span>
            </div>
            {data.funds.map((fund) => {
              const liveVal = Number(fund.value || 0) + Number(sipAdditions[fund.id] || 0);
              return (
                <div key={fund.id} className="finos-sub-item finos-row-between">
                  <div>
                    <div className="finos-item-title">{fund.name}</div>
                    <div className="finos-item-meta">
                      Value ₹{formatINR(liveVal)} • SIP ₹{formatINR(fund.monthlySip)}/mo ({fund.returnPct})
                    </div>
                  </div>
                  <button
                    type="button"
                    className="finos-action-pill"
                    onClick={() =>
                      onTriggerPayment({
                        id: fund.id,
                        name: fund.name,
                        upiId: fund.upiId,
                        category: 'SIP Investment',
                        amount: 2500,
                        note: `Extra SIP top-up: ${fund.name}`,
                        initial: fund.name.charAt(0),
                        sipFundId: fund.id
                      })
                    }
                  >
                    <span>+₹2,500</span>
                    <ArrowUpRight size={12} />
                  </button>
                </div>
              );
            })}
          </div>
        );
      }

      case 'emis_subscriptions': {
        const settledEmis = moduleState.settledEmis || {};
        return (
          <div className="finos-sub-list">
            {data.emis.map((emi) => {
              const isPaid = Boolean(settledEmis[emi.id]);
              return (
                <div key={emi.id} className="finos-sub-item finos-row-between">
                  <div>
                    <div className="finos-item-title">{emi.title}</div>
                    <div className="finos-item-meta" style={{ color: isPaid ? 'var(--surface-success-text)' : 'var(--surface-warn-text)', fontWeight: 600 }}>
                      {isPaid ? 'Paid for current cycle' : emi.dueIn} • ₹{formatINR(emi.amount)}
                    </div>
                  </div>
                  {isPaid ? (
                    <span className="finos-status-tag settled">Paid</span>
                  ) : (
                    <button
                      type="button"
                      className="finos-action-pill"
                      onClick={() =>
                        onTriggerPayment({
                          id: emi.id,
                          name: emi.title,
                          upiId: emi.upiId,
                          category: 'EMI Repayment',
                          amount: emi.amount,
                          note: emi.title,
                          initial: 'E',
                          emiId: emi.id
                        })
                      }
                    >
                      <span>Pay EMI</span>
                      <ArrowUpRight size={12} />
                    </button>
                  )}
                </div>
              );
            })}
            <div className="finos-row-between" style={{ marginTop: '0.2rem' }}>
              <span className="finos-item-meta">Active Subscriptions ({data.subscriptions.length})</span>
              <span className="finos-item-meta">
                ₹{formatINR(data.subscriptions.reduce((s, x) => s + x.amount, 0))}/mo
              </span>
            </div>
            {data.subscriptions.map((sub) => (
              <div key={sub.id} className="finos-sub-item finos-row-between">
                <div>
                  <div className="finos-item-title">{sub.name}</div>
                  <div className="finos-item-meta">{sub.cycle} recurring</div>
                </div>
                <span className="finos-item-amount">₹{sub.amount}</span>
              </div>
            ))}
          </div>
        );
      }

      case 'child_approvals': {
        const statuses = moduleState.approvalStatuses || {};
        const extraReqs = moduleState.teenExtraRequests || [];
        const fallbackReqs = [
          ...extraReqs.map((r) => ({ ...r, childName: r.childName || 'Aarav (Teen)' })),
          ...data.requests
        ].map((r) => ({ ...r, status: statuses[r.id] || r.status }));

        const list =
          approvals.length > 0
            ? approvals.map((a) => ({
                id: a.requestId,
                childName: 'Aarav (Teen)',
                item: a.note || a.merchant.name,
                merchant: a.merchant.name,
                amount: fromPaise(a.amountPaise),
                status: a.status,
                requestedAt: new Date(a.createdAt).toLocaleTimeString('en-IN', {
                  hour: '2-digit',
                  minute: '2-digit'
                })
              }))
            : fallbackReqs;

        return (
          <div className="finos-sub-list">
            {list.map((req) => {
              const status = req.status;
              return (
                <div key={req.id} className="finos-sub-item">
                  <div className="finos-row-between">
                    <div>
                      <div className="finos-item-title">
                        {req.childName}: {req.item}
                      </div>
                      <div className="finos-item-meta">
                        {req.merchant} • ₹{formatINR(req.amount)} • {req.requestedAt}
                      </div>
                    </div>
                    {status !== 'pending' && (
                      <span className={`finos-status-tag ${status}`}>{status}</span>
                    )}
                  </div>
                  {status === 'pending' && (
                    <div style={{ display: 'flex', gap: '0.5rem', marginTop: '0.55rem' }}>
                      <button
                        type="button"
                        className="finos-action-pill approve"
                        onClick={() => onResolveApproval(req, 'approved')}
                      >
                        <Check size={12} />
                        <span>Approve</span>
                      </button>
                      <button
                        type="button"
                        className="finos-action-pill decline"
                        onClick={() => onResolveApproval(req, 'declined')}
                      >
                        <X size={12} />
                        <span>Decline</span>
                      </button>
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        );
      }

      case 'household_bills': {
        const settledBills = moduleState.settledBills || {};
        return (
          <div className="finos-sub-list">
            {data.bills.map((bill) => {
              const isPaid = Boolean(settledBills[bill.id]);
              return (
                <div key={bill.id} className="finos-sub-item finos-row-between">
                  <div>
                    <div className="finos-item-title">{bill.title}</div>
                    <div className="finos-item-meta">{isPaid ? 'Paid' : bill.due}</div>
                  </div>
                  {isPaid ? (
                    <span className="finos-status-tag settled">Paid</span>
                  ) : (
                    <button
                      type="button"
                      className="finos-action-pill"
                      onClick={() =>
                        onTriggerPayment({
                          id: bill.id,
                          name: bill.title,
                          upiId: bill.upiId,
                          category: 'Household Utility',
                          amount: bill.amount,
                          note: `Bill payment: ${bill.title}`,
                          initial: bill.title.charAt(0),
                          billId: bill.id
                        })
                      }
                    >
                      <span>Pay ₹{formatINR(bill.amount)}</span>
                      <ArrowUpRight size={12} />
                    </button>
                  )}
                </div>
              );
            })}
          </div>
        );
      }

      case 'family_budget': {
        return (
          <div className="finos-sub-list">
            {data.buckets.map((bucket) => {
              const matchingTxns = transactions
                .filter((t) => {
                  const txt = `${t.category || ''} ${t.merchant?.name || ''}`.toLowerCase();
                  const lbl = bucket.label.toLowerCase();
                  if (lbl.includes('allowance') && /allowance|family|child/i.test(txt)) return true;
                  if (lbl.includes('grocer') && /grocer|mart|fresh/i.test(txt)) return true;
                  if (lbl.includes('utilit') && /utility|electricity|broadband|bill/i.test(txt)) return true;
                  return false;
                })
                .reduce((s, t) => s + Number(t.amount || 0), 0);
              const spent = matchingTxns > 0 ? matchingTxns : bucket.spent;
              const pct = Math.min(100, Math.round((spent / bucket.limit) * 100));
              return (
                <div key={bucket.label} className="finos-sub-item">
                  <div className="finos-row-between">
                    <span className="finos-item-title">{bucket.label}</span>
                    <span className="finos-item-meta">
                      ₹{formatINR(spent)} / ₹{formatINR(bucket.limit)}
                    </span>
                  </div>
                  <div className="finos-progress-track">
                    <div className="finos-progress-fill" style={{ width: `${pct}%` }} />
                  </div>
                  {bucket.upiId && (
                    <button
                      type="button"
                      className="finos-action-pill"
                      style={{ marginTop: '0.25rem' }}
                      onClick={() =>
                        onTriggerPayment({
                          id: 'child_allowance_topup',
                          name: 'Aarav Teen Allowance',
                          upiId: bucket.upiId,
                          category: 'Child Allowance',
                          amount: bucket.topupAmount,
                          note: 'Weekly allowance transfer',
                          initial: 'A'
                        })
                      }
                    >
                      <span>Send ₹{bucket.topupAmount} Allowance</span>
                      <ArrowUpRight size={12} />
                    </button>
                  )}
                </div>
              );
            })}
          </div>
        );
      }

      case 'cash_flow_prediction': {
        const bizTxns = transactions.filter(
          (t) => t.entityId === 'business' || /sales|supplier|inventory/i.test(t.category || '')
        );
        const dynamicInflow = bizTxns
          .filter((t) => t.type === 'credit')
          .reduce((s, t) => s + Number(t.amount || 0), 0);
        const dynamicOutflow = bizTxns
          .filter((t) => t.type === 'debit')
          .reduce((s, t) => s + Number(t.amount || 0), 0);
        const computedBars =
          bizTxns.length > 0
            ? data.forecastBars.map((b, idx) => ({
                ...b,
                inflow: idx === 0 ? Math.max(b.inflow, dynamicInflow) : b.inflow,
                outflow: idx === 1 ? Math.max(b.outflow, dynamicOutflow) : b.outflow
              }))
            : data.forecastBars;
        const maxVal = Math.max(
          ...computedBars.flatMap((b) => [b.inflow, b.outflow]),
          1
        );
        return (
          <div className="finos-sub-list">
            <div className="finos-row-between">
              <span className="finos-item-meta" style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
                <span style={{ width: 8, height: 8, borderRadius: 2, background: '#10b981' }} /> Inflow
                <span style={{ width: 8, height: 8, borderRadius: 2, background: '#f59e0b', marginLeft: 6 }} /> Outflow
              </span>
              <span className="finos-status-tag pending">
                <AlertTriangle size={10} style={{ marginRight: 3, verticalAlign: 'middle' }} />
                {dynamicOutflow > dynamicInflow ? 'Outflow > Inflow' : 'Cash-Flow Watch'}
              </span>
            </div>

            <div className="finos-cashflow-bars">
              {computedBars.map((bar) => (
                <div key={bar.day} className="cashflow-col">
                  <div className="cashflow-bar-pair">
                    <div
                      className="cf-bar inflow"
                      style={{ height: `${Math.max(12, Math.round((bar.inflow / maxVal) * 70))}px` }}
                      title={`Inflow: ₹${formatINR(bar.inflow)}`}
                    />
                    <div
                      className={`cf-bar outflow ${bar.risk ? 'risk' : ''}`}
                      style={{ height: `${Math.max(12, Math.round((bar.outflow / maxVal) * 70))}px` }}
                      title={`Outflow: ₹${formatINR(bar.outflow)}`}
                    />
                  </div>
                  <span className={`cf-day-label ${bar.risk ? 'risk' : ''}`}>{bar.day}</span>
                </div>
              ))}
            </div>

            <div className="finos-row-between" style={{ paddingTop: '0.25rem' }}>
              <span className="finos-item-meta">Receivables: ₹{formatINR(data.pendingReceivables)}</span>
              <span className="finos-item-meta">Outflows: ₹{formatINR(data.upcomingOutflows)}</span>
            </div>
          </div>
        );
      }

      case 'invoices_pending': {
        const collectedMap = moduleState.collectedInvoices || {};
        return (
          <div className="finos-sub-list">
            {data.invoices.map((inv) => {
              const isCollected = Boolean(collectedMap[inv.id]);
              return (
                <div key={inv.id} className="finos-sub-item finos-row-between">
                  <div>
                    <div className="finos-item-title">
                      {inv.id} • {inv.client}
                    </div>
                    <div className="finos-item-meta">
                      ₹{formatINR(inv.amount)} • {isCollected ? 'Collected' : inv.status}
                    </div>
                  </div>
                  {isCollected ? (
                    <span className="finos-status-tag settled">
                      <CheckCircle2 size={11} style={{ marginRight: 3, verticalAlign: 'middle' }} />
                      Paid
                    </span>
                  ) : (
                    <button
                      type="button"
                      className="finos-action-pill"
                      onClick={() => onCollectInvoice(inv)}
                    >
                      <span>Collect</span>
                    </button>
                  )}
                </div>
              );
            })}
          </div>
        );
      }

      case 'inventory_expenses': {
        const settledExpenses = moduleState.settledExpenses || {};
        return (
          <div className="finos-sub-list">
            {data.expenses.map((exp) => {
              const isPaid = Boolean(settledExpenses[exp.id]);
              return (
                <div key={exp.id} className="finos-sub-item finos-row-between">
                  <div>
                    <div className="finos-item-title">{exp.vendor}</div>
                    <div className="finos-item-meta">{isPaid ? 'Settled' : exp.item}</div>
                  </div>
                  {isPaid ? (
                    <span className="finos-status-tag settled">Paid</span>
                  ) : (
                    <button
                      type="button"
                      className="finos-action-pill"
                      onClick={() =>
                        onTriggerPayment({
                          id: exp.id,
                          name: exp.vendor,
                          upiId: exp.upiId,
                          category: 'Inventory Expense',
                          amount: exp.amount,
                          note: exp.item,
                          initial: exp.vendor.charAt(0),
                          expenseId: exp.id
                        })
                      }
                    >
                      <span>Pay ₹{formatINR(exp.amount)}</span>
                      <ArrowUpRight size={12} />
                    </button>
                  )}
                </div>
              );
            })}
          </div>
        );
      }

      default:
        return null;
    }
  };

  return (
    <div className="finos-modules-stack">
      {modules.map((mod, idx) => {
        const exp = rankingExplanations?.[mod.id];
        return (
        <section
          key={mod.id}
          id={`finos-module-${mod.id}`}
          className={`finos-module-card ${highlightedModuleId === mod.id ? 'highlighted' : ''}`}
        >
          <div className="finos-module-header">
            <div className="finos-module-title-wrap">
              <div className="finos-module-icon">
                <PersonaIcon name={mod.icon} size={16} />
              </div>
              <div>
                <h3 className="finos-module-title">{mod.title}</h3>
                <p className="finos-module-subtitle">
                  {showRankingMeta ? exp?.reason || mod.subtitle : mod.subtitle}
                </p>
              </div>
            </div>

            {showRankingMeta && exp && (
              <div style={{ display: 'flex', alignItems: 'center', gap: '0.4rem', flexShrink: 0 }}>
                <span
                  className="finos-item-meta"
                  style={{ color: personaConfig.theme.accent, fontWeight: 700, fontVariantNumeric: 'tabular-nums' }}
                  title="Context Engine Priority Score"
                >
                  #{idx + 1} · {exp.score.toFixed(0)}
                </span>
                {onTogglePin && (
                  <button
                    type="button"
                    onClick={() => onTogglePin(mod.id)}
                    title={exp.isPinned ? 'Unpin module' : 'Pin module to top'}
                    style={{
                      color: exp.isPinned ? personaConfig.theme.accent : 'var(--finos-text-dim)',
                      padding: '4px',
                      borderRadius: '6px',
                      background: exp.isPinned ? personaConfig.theme.accentSoft : 'transparent'
                    }}
                  >
                    <Pin size={13} />
                  </button>
                )}
              </div>
            )}
          </div>

          {renderModuleContent(mod)}
        </section>
        );
      })}
    </div>
  );
}
