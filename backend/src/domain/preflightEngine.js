// Intelligent Payment Preflight Engine (Pure JS — Zero Express/LLM Imports)

import { toPaise, formatPaiseINR } from './money.js';
import { categorizeTransaction } from './categorizationEngine.js';
import { evaluateCandidateTransactionAnomaly } from './anomalyEngine.js';
import { normalizeApprovalExpiry } from './approvalService.js';

export function assessPayment({
  profile,
  financialSnapshot,
  merchant = {},
  amountPaise,
  note = '',
  learnedRules = {},
  feedbackModel = null,
  categoryBands = null,
  approvalRecord = null,
  paymentIntentId = null,
  now = new Date()
}) {
  const checks = [];
  const balancePaise =
    typeof financialSnapshot?.balancePaise === 'number'
      ? financialSnapshot.balancePaise
      : toPaise(financialSnapshot?.balance || 0);
  const modules = financialSnapshot?.modules || {};
  const transactions = financialSnapshot?.transactions || [];
  const persona = profile?.identity?.persona || 'student';

  // 1. Validate amount boundaries
  if (!Number.isInteger(amountPaise) || amountPaise <= 0) {
    checks.push({
      id: 'chk_invalid_amount',
      level: 'blocking',
      code: 'INVALID_AMOUNT',
      title: 'Invalid payment amount',
      message: 'Please enter a valid demo amount greater than ₹0.',
      dismissible: false
    });
    return {
      allowedToProceed: false,
      requiresApproval: false,
      checks,
      categorization: null,
      summary: { amountPaise: 0, balancePaise, postPaymentBalancePaise: balancePaise }
    };
  }

  if (amountPaise > toPaise(100000)) {
    checks.push({
      id: 'chk_max_cap',
      level: 'blocking',
      code: 'EXCEEDS_SIM_CAP',
      title: 'Exceeds simulation cap',
      message: 'Maximum demo payment limit is ₹1,00,000.',
      dismissible: false
    });
  }

  // 2. Auto-categorization & entity inference (Stage 2)
  const categorization = categorizeTransaction({
    merchant,
    note,
    amountPaise,
    existingCategory: merchant?.category,
    profile,
    learnedRules,
    feedbackModel
  });

  // 3. Insufficient funds check (Mandatory blocking)
  const postPaymentBalancePaise = balancePaise - amountPaise;
  if (amountPaise > balancePaise) {
    const shortfallPaise = amountPaise - balancePaise;
    checks.push({
      id: 'chk_insufficient_balance',
      level: 'blocking',
      code: 'INSUFFICIENT_FUNDS',
      title: 'Insufficient balance',
      message: `Insufficient funds: short by ₹${formatPaiseINR(shortfallPaise)} (available: ₹${formatPaiseINR(balancePaise)}).`,
      dismissible: false,
      metric: `Short ₹${formatPaiseINR(shortfallPaise)}`
    });
  }

  // 4. Parental spending restriction check (Below 18 / Parental Controlled)
  let requiresApproval = false;
  let boundApprovalStatus = null;
  const isParentalControlled =
    profile?.identity?.controlMode === 'parental_controlled' ||
    profile?.identity?.ageGroup === 'below_18' ||
    persona === 'teenager';

  if (isParentalControlled) {
    const thresholdPaise = toPaise(modules.spendingLimit?.approvalThreshold ?? 500);
    if (amountPaise > thresholdPaise) {
      const checkedApproval = approvalRecord
        ? normalizeApprovalExpiry(approvalRecord, now instanceof Date ? now.getTime() : Date.now())
        : null;

      const matchesBinding =
        checkedApproval &&
        checkedApproval.status === 'approved' &&
        checkedApproval.amountPaise === amountPaise &&
        String(checkedApproval.merchant?.upiId || '').toLowerCase() ===
          String(merchant?.upiId || '').toLowerCase() &&
        (!paymentIntentId || checkedApproval.paymentIntentId === paymentIntentId);

      if (matchesBinding) {
        boundApprovalStatus = 'approved';
        checks.push({
          id: 'chk_parent_approved',
          level: 'info',
          code: 'PARENTAL_APPROVAL_VERIFIED',
          title: 'Parental approval verified',
          message: `Authorized by Parent for ₹${formatPaiseINR(amountPaise)} to ${merchant.name}.`,
          dismissible: false,
          metric: 'Approved'
        });
      } else {
        requiresApproval = true;
        boundApprovalStatus = checkedApproval?.status || 'required';
        checks.push({
          id: 'chk_parent_restriction',
          level: 'blocking',
          code: 'PARENTAL_APPROVAL_REQUIRED',
          title: 'Parental approval required',
          message:
            checkedApproval?.status === 'pending'
              ? `Approval request (${checkedApproval.requestId}) is pending Parent review.`
              : checkedApproval?.status === 'declined'
                ? 'Parent declined this purchase request.'
                : `This payment (₹${formatPaiseINR(amountPaise)}) exceeds your ₹${formatPaiseINR(thresholdPaise)} guardrail and requires parental approval.`,
          dismissible: false,
          metric: `Cap ₹${formatPaiseINR(thresholdPaise)}`
        });
      }
    }

    // Teen weekly limit warning (non-blocking if <= approvalThreshold or approved)
    if (modules.spendingLimit && modules.spendingLimit.limit > 0) {
      const limitPaise = toPaise(modules.spendingLimit.limit);
      const spentPaise = toPaise(modules.spendingLimit.spent || 0);
      const remainingLimitPaise = Math.max(0, limitPaise - spentPaise);
      if (amountPaise > remainingLimitPaise) {
        const exceedPaise = amountPaise - remainingLimitPaise;
        checks.push({
          id: 'chk_weekly_limit_warn',
          level: 'warning',
          code: 'WEEKLY_LIMIT_EXCEEDED',
          title: 'Weekly spending limit exceeded',
          message: `This payment will exceed your weekly spending limit by ₹${formatPaiseINR(exceedPaise)}.`,
          dismissible: true,
          metric: `+₹${formatPaiseINR(exceedPaise)}`
        });
      }
    }
  }

  // 5. Category budget check (Non-blocking warning)
  const catLower = String(categorization.category || '').toLowerCase();
  let hadBudgetWarning = false;

  if (
    modules.foodBudget &&
    modules.foodBudget.budget > 0 &&
    /food|cafeteria|canteen|catering|dining/i.test(catLower)
  ) {
    const budgetPaise = toPaise(modules.foodBudget.budget);
    const spentPaise = toPaise(modules.foodBudget.spent || 0);
    const remainingPaise = Math.max(0, budgetPaise - spentPaise);
    if (amountPaise > remainingPaise) {
      hadBudgetWarning = true;
      const exceedPaise = amountPaise - remainingPaise;
      checks.push({
        id: 'chk_food_budget_exceeded',
        level: 'warning',
        code: 'CATEGORY_BUDGET_EXCEEDED',
        title: 'Food budget exceeded',
        message: `This payment will exceed your food budget by ₹${formatPaiseINR(exceedPaise)}.`,
        dismissible: true,
        metric: `Over by ₹${formatPaiseINR(exceedPaise)}`
      });
    }
  }

  if (
    modules.travelPass &&
    modules.travelPass.monthlyTravelCap > 0 &&
    /travel|metro|fuel|transport|commute/i.test(catLower)
  ) {
    const capPaise = toPaise(modules.travelPass.monthlyTravelCap);
    const spentPaise = toPaise(modules.travelPass.travelSpent || 0);
    const remainingPaise = Math.max(0, capPaise - spentPaise);
    if (amountPaise > remainingPaise) {
      hadBudgetWarning = true;
      const exceedPaise = amountPaise - remainingPaise;
      checks.push({
        id: 'chk_travel_budget_exceeded',
        level: 'warning',
        code: 'CATEGORY_BUDGET_EXCEEDED',
        title: 'Travel budget exceeded',
        message: `This payment will exceed your monthly travel cap by ₹${formatPaiseINR(exceedPaise)}.`,
        dismissible: true,
        metric: `Over by ₹${formatPaiseINR(exceedPaise)}`
      });
    }
  }

  // 6. Upcoming financial commitments check (EMIs, rent, household bills, supplier commitments)
  let upcomingCommitmentsPaise = 0;
  let commitmentLabel = null;

  if (modules.emisSubscriptions?.emis?.length) {
    const soonest = [...modules.emisSubscriptions.emis].sort(
      (a, b) => (a.dueInDays ?? 99) - (b.dueInDays ?? 99)
    )[0];
    if (soonest) {
      upcomingCommitmentsPaise += toPaise(soonest.amount || 0);
      commitmentLabel = `${soonest.title} (due in ${soonest.dueInDays}d)`;
    }
  }
  if (modules.householdBills?.length) {
    const billsSum = modules.householdBills.reduce((s, b) => s + toPaise(b.amount || 0), 0);
    upcomingCommitmentsPaise += billsSum;
    if (!commitmentLabel) commitmentLabel = `${modules.householdBills.length} upcoming household bills`;
  }
  if (modules.cashFlow?.upcomingOutflows) {
    upcomingCommitmentsPaise += toPaise(modules.cashFlow.upcomingOutflows);
    if (!commitmentLabel) commitmentLabel = 'upcoming supplier & tax commitments';
  }

  if (
    upcomingCommitmentsPaise > 0 &&
    postPaymentBalancePaise >= 0 &&
    postPaymentBalancePaise < upcomingCommitmentsPaise
  ) {
    const gapPaise = upcomingCommitmentsPaise - postPaymentBalancePaise;
    checks.push({
      id: 'chk_commitment_shortfall',
      level: 'warning',
      code: 'COMMITMENT_RISK',
      title: 'Upcoming commitment risk',
      message: `This purchase may leave insufficient funds for ${commitmentLabel} (projected shortfall of ₹${formatPaiseINR(gapPaise)}).`,
      dismissible: true,
      metric: `Gap ₹${formatPaiseINR(gapPaise)}`
    });
  }

  // 7. Savings goals impact check
  if (Array.isArray(modules.savingsGoals) && modules.savingsGoals.length > 0 && postPaymentBalancePaise >= 0) {
    const activeGoal = modules.savingsGoals.find((g) => g.saved < g.target);
    if (activeGoal && postPaymentBalancePaise < toPaise(250)) {
      checks.push({
        id: 'chk_goal_reserve',
        level: 'info',
        code: 'GOAL_BUFFER_LOW',
        title: 'Low buffer for savings goal',
        message: `Remaining balance (₹${formatPaiseINR(postPaymentBalancePaise)}) will limit boosts toward "${activeGoal.title}".`,
        dismissible: true
      });
    }
  }

  // 8. Statistical unusual spending check (never claims fraud; shares P95 weekly bands)
  const anomaly = evaluateCandidateTransactionAnomaly({
    transactions,
    amountPaise,
    merchant,
    category: categorization.category,
    categoryBands,
    now
  });

  if (anomaly.isUnusual) {
    checks.push({
      id: 'chk_unusual_spend',
      level: 'warning',
      code: 'UNUSUAL_SPENDING',
      title: 'Unusual transaction size',
      message: anomaly.reason,
      dismissible: true,
      metric: `${anomaly.multiplier}x median`,
      disclaimer: anomaly.disclaimer
    });
  }

  // 9. Positive budget check when payment is clean and within budget
  const hasBlocking = checks.some((c) => c.level === 'blocking');
  const hasWarnings = checks.some((c) => c.level === 'warning');
  if (!hasBlocking && !hasWarnings && !hadBudgetWarning) {
    checks.push({
      id: 'chk_within_budget',
      level: 'info',
      code: 'WITHIN_PLANNED_BUDGET',
      title: 'Within planned budget',
      message: 'This payment is within your planned budget and available balance.',
      dismissible: false,
      metric: 'Healthy'
    });
  }

  return {
    allowedToProceed: !hasBlocking,
    requiresApproval,
    boundApprovalStatus,
    categorization,
    anomaly,
    checks,
    summary: {
      amountPaise,
      balancePaise,
      postPaymentBalancePaise: Math.max(0, postPaymentBalancePaise),
      projectedShortfallPaise:
        upcomingCommitmentsPaise > Math.max(0, postPaymentBalancePaise)
          ? upcomingCommitmentsPaise - Math.max(0, postPaymentBalancePaise)
          : 0,
      category: categorization.category,
      entityType: categorization.entityType
    }
  };
}
