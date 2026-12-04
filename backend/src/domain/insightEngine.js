// Deterministic Financial Insight Engine (Pure JS — Zero LLM, Zero UI Imports)
// Generates insights solely from observed context & transaction data.
// Explicitly signals insufficient_data when data is too sparse.

import { formatPaiseINR, toPaise } from './money.js';

function makeInsight({
  id,
  type,
  severity,
  title,
  message,
  metric,
  supportingData,
  associatedFeatureId,
  generatedAt
}) {
  return {
    id,
    type,
    severity,
    title,
    message,
    metric,
    supportingData,
    associatedFeatureId,
    generatedAt
  };
}

export function generateFinancialInsights(financialContext, options = {}) {
  const generatedAt = (options.now instanceof Date ? options.now : new Date()).toISOString();
  const { modules, transactions, balancePaise } = financialContext.context;
  const { categoryStats, totalCompletedDebits } = financialContext.behaviour;
  const insights = [];

  // 1. Budget utilization (Student food budget or Teenager weekly spending limit)
  if (modules.foodBudget && modules.foodBudget.budget > 0) {
    const { spent, budget } = modules.foodBudget;
    const remaining = Math.max(0, budget - spent);
    const pct = Math.round((spent / budget) * 100);
    insights.push(
      makeInsight({
        id: `ins_food_budget_${financialContext.profileId}`,
        type: 'budget_utilization',
        severity: pct >= 85 ? 'warning' : pct >= 65 ? 'info' : 'positive',
        title: 'Food budget pacing',
        message: `₹${remaining.toLocaleString('en-IN')} left in your ₹${budget.toLocaleString('en-IN')} food budget (${pct}% used).`,
        metric: `${pct}% used`,
        supportingData: { spent, budget, remaining, utilizationPct: pct },
        associatedFeatureId: 'food_budget',
        generatedAt
      })
    );
  }

  if (modules.travelPass && modules.travelPass.monthlyTravelCap > 0) {
    const { travelSpent, monthlyTravelCap, metroBalance } = modules.travelPass;
    const pct = Math.round((travelSpent / monthlyTravelCap) * 100);
    insights.push(
      makeInsight({
        id: `ins_travel_budget_${financialContext.profileId}`,
        type: 'budget_utilization',
        severity: metroBalance < 200 || pct >= 80 ? 'warning' : 'info',
        title: 'Commute & travel utilization',
        message: `₹${travelSpent.toLocaleString('en-IN')} spent of ₹${monthlyTravelCap.toLocaleString('en-IN')} monthly travel cap; pass balance is ₹${metroBalance}.`,
        metric: `${pct}% used`,
        supportingData: { travelSpent, monthlyTravelCap, metroBalance, utilizationPct: pct },
        associatedFeatureId: 'travel_pass',
        generatedAt
      })
    );
  }

  if (modules.spendingLimit && modules.spendingLimit.limit > 0) {
    const { spent, limit } = modules.spendingLimit;
    const pct = Math.round((spent / limit) * 100);
    const remaining = Math.max(0, limit - spent);
    insights.push(
      makeInsight({
        id: `ins_spending_limit_${financialContext.profileId}`,
        type: 'budget_utilization',
        severity: pct >= 85 ? 'warning' : 'info',
        title: 'Weekly guardrail status',
        message: `₹${remaining.toLocaleString('en-IN')} left in your ₹${limit.toLocaleString('en-IN')} weekly spending limit.`,
        metric: `₹${remaining} left`,
        supportingData: { spent, limit, remaining, utilizationPct: pct },
        associatedFeatureId: 'spending_limit',
        generatedAt
      })
    );
  }

  // 2. Unusual spending amounts (deterministic >1.75x median completed debit when >= 3 debits exist)
  const completedDebits = transactions.filter((t) => {
    const s = t.status || 'successful';
    return (
      t.type === 'debit' &&
      (s === 'successful' || s === 'completed') &&
      t.entityId !== 'internal_transfer' &&
      t.entityType !== 'internal_transfer'
    );
  });
  if (completedDebits.length >= 3) {
    const sorted = [...completedDebits]
      .map((t) => (typeof t.amountPaise === 'number' ? t.amountPaise : toPaise(t.amount || 0)))
      .sort((a, b) => a - b);
    const medianPaise = sorted[Math.floor(sorted.length / 2)];
    const maxTxn = completedDebits.reduce((max, t) => {
      const p = typeof t.amountPaise === 'number' ? t.amountPaise : toPaise(t.amount || 0);
      return p > max.paise ? { txn: t, paise: p } : max;
    }, { txn: null, paise: 0 });

    if (medianPaise > 0 && maxTxn.paise >= medianPaise * 1.75) {
      const ratio = (maxTxn.paise / medianPaise).toFixed(1);
      insights.push(
        makeInsight({
          id: `ins_unusual_spend_${financialContext.profileId}`,
          type: 'unusual_spending',
          severity: 'warning',
          title: 'Higher-than-usual expense detected',
          message: `Recent ${maxTxn.txn.category || 'UPI'} payment of ₹${formatPaiseINR(maxTxn.paise)} is ${ratio}x your typical transaction median.`,
          metric: `${ratio}x median`,
          supportingData: {
            amountPaise: maxTxn.paise,
            medianPaise,
            category: maxTxn.txn.category || 'General'
          },
          associatedFeatureId: 'scan_pay',
          generatedAt
        })
      );
    }
  }

  // 3. Upcoming bills / EMIs
  if (modules.emisSubscriptions?.emis?.length) {
    const soonest = [...modules.emisSubscriptions.emis].sort((a, b) => (a.dueInDays ?? 99) - (b.dueInDays ?? 99))[0];
    if (soonest) {
      const emiPaise = toPaise(soonest.amount || 0);
      const covered = balancePaise >= emiPaise;
      insights.push(
        makeInsight({
          id: `ins_upcoming_emi_${soonest.id}`,
          type: 'upcoming_bills',
          severity: (soonest.dueInDays ?? 99) <= 3 || !covered ? 'warning' : 'info',
          title: 'Upcoming EMI commitment',
          message: `${soonest.title} (₹${soonest.amount.toLocaleString('en-IN')}) is due in ${soonest.dueInDays} days. ${
            covered ? 'Current balance covers this EMI.' : 'Current balance is below EMI amount.'
          }`,
          metric: `${soonest.dueInDays}d`,
          supportingData: { emiId: soonest.id, amount: soonest.amount, dueInDays: soonest.dueInDays, covered },
          associatedFeatureId: 'emis_subscriptions',
          generatedAt
        })
      );
    }
  }

  if (modules.householdBills?.length) {
    const totalBills = modules.householdBills.reduce((sum, b) => sum + Number(b.amount || 0), 0);
    const soonest = [...modules.householdBills].sort((a, b) => (a.dueInDays ?? 99) - (b.dueInDays ?? 99))[0];
    insights.push(
      makeInsight({
        id: `ins_household_bills_${financialContext.profileId}`,
        type: 'upcoming_bills',
        severity: (soonest?.dueInDays ?? 99) <= 3 ? 'warning' : 'info',
        title: 'Household bills due',
        message: `${modules.householdBills.length} utility bills totaling ₹${totalBills.toLocaleString('en-IN')} are due soon (next in ${soonest?.dueInDays ?? '?'} days).`,
        metric: `₹${totalBills.toLocaleString('en-IN')}`,
        supportingData: { count: modules.householdBills.length, totalBills },
        associatedFeatureId: 'household_bills',
        generatedAt
      })
    );
  }

  // 4. Pending parental approvals
  const approvalList = modules.parentalApprovals || modules.childApprovals;
  if (Array.isArray(approvalList)) {
    const pending = approvalList.filter((r) => r.status === 'pending');
    if (pending.length > 0) {
      const pendingTotal = pending.reduce((sum, r) => sum + Number(r.amount || 0), 0);
      insights.push(
        makeInsight({
          id: `ins_pending_approvals_${financialContext.profileId}`,
          type: 'pending_approvals',
          severity: 'warning',
          title: 'Pending approval requests',
          message: `${pending.length} purchase request${pending.length > 1 ? 's' : ''} totaling ₹${pendingTotal.toLocaleString('en-IN')} await review.`,
          metric: `${pending.length} pending`,
          supportingData: { pendingCount: pending.length, pendingTotal },
          associatedFeatureId: modules.childApprovals ? 'child_approvals' : 'parental_approvals',
          generatedAt
        })
      );
    }
  }

  // 5. Savings goal progress
  if (Array.isArray(modules.savingsGoals) && modules.savingsGoals.length > 0) {
    const primaryGoal = modules.savingsGoals[0];
    const pct = primaryGoal.target > 0 ? Math.round((primaryGoal.saved / primaryGoal.target) * 100) : 0;
    const remaining = Math.max(0, primaryGoal.target - primaryGoal.saved);
    insights.push(
      makeInsight({
        id: `ins_savings_goal_${primaryGoal.id}`,
        type: 'savings_goal_progress',
        severity: pct >= 70 ? 'positive' : 'info',
        title: 'Savings goal progress',
        message:
          remaining === 0
            ? `Goal "${primaryGoal.title}" has reached 100% of target.`
            : `₹${remaining.toLocaleString('en-IN')} away from "${primaryGoal.title}" (${pct}% funded).`,
        metric: `${pct}%`,
        supportingData: { goalId: primaryGoal.id, saved: primaryGoal.saved, target: primaryGoal.target, pct },
        associatedFeatureId: 'savings_goals',
        generatedAt
      })
    );
  }

  // 6. Business receivables
  if (Array.isArray(modules.invoices)) {
    const pendingInvs = modules.invoices.filter((i) => !i.collected);
    const pendingTotal = pendingInvs.reduce((sum, i) => sum + Number(i.amount || 0), 0);
    const overdueCount = pendingInvs.filter((i) => i.overdue).length;
    insights.push(
      makeInsight({
        id: `ins_business_receivables_${financialContext.profileId}`,
        type: 'business_receivables',
        severity: overdueCount > 0 ? 'warning' : pendingInvs.length > 0 ? 'info' : 'positive',
        title: 'Business receivables status',
        message:
          pendingInvs.length === 0
            ? 'All tracked client invoices have been collected.'
            : `₹${pendingTotal.toLocaleString('en-IN')} pending across ${pendingInvs.length} invoice${pendingInvs.length > 1 ? 's' : ''} (${overdueCount} overdue).`,
        metric: pendingInvs.length === 0 ? 'All paid' : `₹${pendingTotal.toLocaleString('en-IN')}`,
        supportingData: { pendingCount: pendingInvs.length, pendingTotal, overdueCount },
        associatedFeatureId: 'invoices_pending',
        generatedAt
      })
    );
  }

  // 7. Upcoming business payment commitments & 8. Potential cash-flow shortages
  if (modules.cashFlow) {
    const cf = modules.cashFlow;
    const outflowsPaise = toPaise(cf.upcomingOutflows || 0);
    const receivablesPaise = toPaise(cf.pendingReceivables || 0);
    const projectedAfterOutflowsPaise = balancePaise - outflowsPaise;

    if (Array.isArray(modules.inventoryExpenses) && modules.inventoryExpenses.length > 0) {
      const invTotal = modules.inventoryExpenses.reduce((s, e) => s + Number(e.amount || 0), 0);
      insights.push(
        makeInsight({
          id: `ins_biz_commitments_${financialContext.profileId}`,
          type: 'business_commitments',
          severity: 'info',
          title: 'Upcoming supplier commitments',
          message: `₹${cf.upcomingOutflows.toLocaleString('en-IN')} in upcoming supplier & tax outflows (including ₹${invTotal.toLocaleString('en-IN')} inventory restocks).`,
          metric: `₹${cf.upcomingOutflows.toLocaleString('en-IN')}`,
          supportingData: { upcomingOutflows: cf.upcomingOutflows, inventoryTotal: invTotal },
          associatedFeatureId: 'inventory_expenses',
          generatedAt
        })
      );
    }

    const dipRisk = projectedAfterOutflowsPaise < toPaise(50000) && receivablesPaise > 0;
    insights.push(
      makeInsight({
        id: `ins_cashflow_shortage_${financialContext.profileId}`,
        type: 'cash_flow_shortage',
        severity: dipRisk || cf.hasShortageRisk ? 'warning' : 'positive',
        title: 'Cash-flow projection',
        message:
          dipRisk || cf.hasShortageRisk
            ? `Upcoming outflows (₹${cf.upcomingOutflows.toLocaleString('en-IN')}) could tighten working capital unless ₹${cf.pendingReceivables.toLocaleString('en-IN')} in receivables are collected.`
            : 'Projected working capital remains healthy against upcoming scheduled outflows.',
        metric: dipRisk || cf.hasShortageRisk ? 'Dip risk' : 'Healthy',
        supportingData: {
          balancePaise,
          upcomingOutflows: cf.upcomingOutflows,
          pendingReceivables: cf.pendingReceivables,
          projectedAfterOutflowsPaise
        },
        associatedFeatureId: 'cash_flow_prediction',
        generatedAt
      })
    );
  }

  // Category dominance insight when meaningful spending exists
  const topCat = Object.values(categoryStats || {}).sort((a, b) => b.spendShare - a.spendShare)[0];
  if (topCat && totalCompletedDebits >= 2 && topCat.spendShare >= 35) {
    insights.push(
      makeInsight({
        id: `ins_top_category_${financialContext.profileId}`,
        type: 'spending_pattern',
        severity: 'info',
        title: `Top spending category: ${topCat.category}`,
        message: `${topCat.category} accounts for ${topCat.spendShare}% of recent completed expenses across ${topCat.count} transaction${topCat.count > 1 ? 's' : ''}.`,
        metric: `${topCat.spendShare}%`,
        supportingData: { category: topCat.category, spendShare: topCat.spendShare, count: topCat.count },
        associatedFeatureId: 'scan_pay',
        generatedAt
      })
    );
  }

  // Explicit insufficient-data guard
  if (insights.length === 0 || (totalCompletedDebits === 0 && Object.keys(modules).length === 0)) {
    insights.push(
      makeInsight({
        id: `ins_insufficient_${financialContext.profileId}`,
        type: 'insufficient_data',
        severity: 'info',
        title: 'Insufficient financial history',
        message: 'A reliable insight cannot yet be generated because transaction and module history are insufficient.',
        metric: 'Cold start',
        supportingData: { totalCompletedDebits },
        associatedFeatureId: 'scan_pay',
        generatedAt
      })
    );
  }

  return insights;
}
