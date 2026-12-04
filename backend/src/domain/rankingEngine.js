// Deterministic Feature-Ranking Engine (Pure JS — Zero LLM, Zero UI Imports)
// Weights: Persona 30% + Behaviour 30% + Urgency 25% + Goal Relevance 15%

import { toPaise } from './money.js';

export const RANKING_WEIGHTS = {
  personaRelevance: 0.3,
  behaviour: 0.3,
  urgency: 0.25,
  goalRelevance: 0.15
};

const STABILITY_HYSTERESIS_POINTS = 3;

function clamp0to100(value) {
  return Math.max(0, Math.min(100, Math.round(value * 100) / 100));
}

function normalizeText(value) {
  return String(value || '').trim().toLowerCase();
}

function computeBehaviourComponent(feature, financialContext) {
  const { behaviour } = financialContext;
  const isColdStart = behaviour.totalEvents === 0 && behaviour.totalCompletedDebits === 0;

  if (isColdStart) {
    // Cold-start fallback: neutral scaled baseline by defaultPriority
    return {
      score: clamp0to100(feature.defaultPriority * 0.5),
      reasonPart: null,
      isColdStart: true,
      matchedCategoryShare: 0,
      matchedCategoryCount: 0
    };
  }

  // 1. Recency-weighted feature usage (up to 45 pts)
  const usage = behaviour.featureUsage[feature.id] || behaviour.featureUsage[feature.quickActionId];
  const usageWeighted = usage ? Math.min(45, usage.weightedScore * 15) : 0;

  // 2. Transaction-category frequency & discretionary spend share (up to 55 pts)
  const relevantSet = new Set((feature.relevantCategories || []).map(normalizeText));
  let matchedCount = 0;
  let matchedShare = 0;
  let topMatchedCategory = null;

  for (const stat of Object.values(behaviour.categoryStats || {})) {
    const statCat = normalizeText(stat.category);
    const isMatch =
      relevantSet.has(statCat) ||
      [...relevantSet].some((rel) => statCat.includes(rel) || rel.includes(statCat));

    if (isMatch) {
      matchedCount += stat.count;
      matchedShare += stat.spendShare;
      if (!topMatchedCategory || stat.spendShare > topMatchedCategory.spendShare) {
        topMatchedCategory = stat;
      }
    }
  }

  matchedShare = Math.min(100, matchedShare);
  const frequencyBonus =
    behaviour.totalCompletedDebits > 0
      ? Math.min(25, (matchedCount / behaviour.totalCompletedDebits) * 35)
      : 0;
  const shareBonus = Math.min(30, matchedShare * 0.55);

  const rawScore = clamp0to100(usageWeighted + frequencyBonus + shareBonus);

  let reasonPart = null;
  if (matchedShare >= 25 && topMatchedCategory) {
    reasonPart = `${topMatchedCategory.category} represents ${matchedShare}% of recent discretionary spending`;
  } else if (matchedCount >= 2 && topMatchedCategory) {
    reasonPart = `${topMatchedCategory.category} is one of your most frequent expenses (${matchedCount} transactions)`;
  } else if (usage && usage.rawCount > 0) {
    reasonPart = `it was frequently accessed in recent sessions`;
  }

  return {
    score: rawScore,
    reasonPart,
    isColdStart: false,
    matchedCategoryShare: matchedShare,
    matchedCategoryCount: matchedCount
  };
}

function computeUrgencyComponent(feature, financialContext) {
  const { modules, balancePaise } = financialContext.context;
  let score = 15;
  let reasonPart = null;

  switch (feature.id) {
    case 'scan_pay':
      score = 65;
      break;
    case 'security_controls':
      score = 40;
      break;
    case 'food_budget': {
      const fb = modules.foodBudget;
      if (fb && fb.budget > 0) {
        const pct = Math.round((fb.spent / fb.budget) * 100);
        if (pct >= 80) {
          score = 92;
          reasonPart = `${pct}% of food budget is already used`;
        } else if (pct >= 60) {
          score = 68;
          reasonPart = `${pct}% of food budget used`;
        } else {
          score = 25;
        }
      }
      break;
    }
    case 'split_bills': {
      const splits = modules.splits || [];
      const unsettled = splits.filter((s) => !s.settled);
      if (unsettled.length >= 2) {
        score = 84;
        reasonPart = `${unsettled.length} group bill splits are awaiting settlement`;
      } else if (unsettled.length === 1) {
        score = 62;
        reasonPart = `1 pending bill split awaiting settlement`;
      } else {
        score = 15;
      }
      break;
    }
    case 'travel_pass': {
      const tp = modules.travelPass;
      if (tp) {
        const capPct = tp.monthlyTravelCap > 0 ? Math.round((tp.travelSpent / tp.monthlyTravelCap) * 100) : 0;
        if (tp.metroBalance < 200 || capPct >= 80) {
          score = 85;
          reasonPart =
            tp.metroBalance < 200
              ? `transit pass balance is low (₹${tp.metroBalance})`
              : `${capPct}% of monthly travel cap used`;
        } else if (capPct >= 55) {
          score = 64;
        } else {
          score = 30;
        }
      }
      break;
    }
    case 'spending_limit': {
      const sl = modules.spendingLimit;
      if (sl && sl.limit > 0) {
        const pct = Math.round((sl.spent / sl.limit) * 100);
        score = pct >= 80 ? 90 : pct >= 60 ? 68 : 30;
        if (pct >= 75) reasonPart = `${pct}% of weekly spending guardrail used`;
      }
      break;
    }
    case 'savings_goals': {
      const goals = modules.savingsGoals || [];
      const nearTarget = goals.find((g) => g.target > 0 && g.saved / g.target >= 0.7 && g.saved < g.target);
      if (nearTarget) {
        score = 72;
        reasonPart = `${nearTarget.title} is ${Math.round((nearTarget.saved / nearTarget.target) * 100)}% funded`;
      } else {
        score = 40;
      }
      break;
    }
    case 'parental_approvals':
    case 'child_approvals': {
      const reqs = modules.parentalApprovals || modules.childApprovals || [];
      const pending = reqs.filter((r) => r.status === 'pending');
      if (pending.length > 0) {
        score = Math.min(100, 78 + pending.length * 9);
        reasonPart = `${pending.length} approval request${pending.length > 1 ? 's are' : ' is'} pending`;
      } else {
        score = 20;
      }
      break;
    }
    case 'emis_subscriptions': {
      const emis = modules.emisSubscriptions?.emis || [];
      const urgentEmi = emis.find((e) => (e.dueInDays ?? 99) <= 5);
      if (urgentEmi) {
        score = 94;
        reasonPart = `${urgentEmi.title} is due in ${urgentEmi.dueInDays} days`;
      } else {
        score = 35;
      }
      break;
    }
    case 'salary_cashflow': {
      const sc = modules.salaryCashflow;
      if (sc && sc.rentDueDays <= 5) {
        score = 80;
        reasonPart = `rent payment is due in ${sc.rentDueDays} days`;
      } else {
        score = 42;
      }
      break;
    }
    case 'investments':
      score = 45;
      break;
    case 'household_bills': {
      const bills = modules.householdBills || [];
      const urgent = bills.filter((b) => (b.dueInDays ?? 99) <= 5);
      if (urgent.length > 0) {
        score = 88;
        reasonPart = `${urgent.length} household bill${urgent.length > 1 ? 's' : ''} due within 5 days`;
      } else {
        score = 35;
      }
      break;
    }
    case 'family_budget':
      score = 48;
      break;
    case 'cash_flow_prediction': {
      const cf = modules.cashFlow;
      if (cf) {
        const upcomingOutflowsPaise = toPaise(cf.upcomingOutflows || 0);
        const pendingReceivablesPaise = toPaise(cf.pendingReceivables || 0);
        if (upcomingOutflowsPaise > balancePaise || cf.hasShortageRisk) {
          score = 96;
          reasonPart = `upcoming supplier & tax outflows risk a cash-flow shortage`;
        } else if (pendingReceivablesPaise > 0) {
          score = 65;
        }
      }
      break;
    }
    case 'invoices_pending': {
      const invs = (modules.invoices || []).filter((i) => !i.collected);
      const overdue = invs.filter((i) => i.overdue);
      if (overdue.length > 0) {
        score = 90;
        reasonPart = `${overdue.length} overdue invoice${overdue.length > 1 ? 's' : ''} awaiting collection`;
      } else if (invs.length > 0) {
        score = 70;
        reasonPart = `${invs.length} pending invoice${invs.length > 1 ? 's' : ''} open`;
      } else {
        score = 20;
      }
      break;
    }
    case 'inventory_expenses': {
      const exps = modules.inventoryExpenses || [];
      score = exps.length > 0 ? 55 : 25;
      break;
    }
    default:
      score = 30;
  }

  return {
    score: clamp0to100(score),
    reasonPart
  };
}

function computeGoalComponent(feature, financialContext) {
  const { goals, priorities } = financialContext.intent;
  const featureGoals = new Set((feature.relatedGoals || []).map(normalizeText));
  const featureCats = new Set((feature.relevantCategories || []).map(normalizeText));

  let matchedScore = 25;
  let reasonPart = null;

  for (const goal of goals) {
    const goalKey = normalizeText(goal.key || goal.category || goal.title);
    const matchesGoal =
      featureGoals.has(goalKey) ||
      [...featureGoals].some((fg) => goalKey.includes(fg) || fg.includes(goalKey)) ||
      [...featureCats].some((fc) => goalKey.includes(fc) || fc.includes(goalKey));

    if (matchesGoal) {
      const weight = goal.priority === 'high' ? 95 : goal.priority === 'medium' ? 75 : 55;
      if (weight > matchedScore) {
        matchedScore = weight;
        reasonPart = `it aligns with your goal "${goal.title || goal.key}"`;
      }
    }
  }

  for (const prio of priorities) {
    const prioKey = normalizeText(prio);
    const matchesPrio =
      featureGoals.has(prioKey) ||
      [...featureCats].some((fc) => prioKey.includes(fc) || fc.includes(prioKey)) ||
      normalizeText(feature.id).includes(prioKey);

    if (matchesPrio && matchedScore < 88) {
      matchedScore = 88;
      reasonPart = `it matches your "${prio}" priority`;
    }
  }

  return {
    score: clamp0to100(matchedScore),
    reasonPart
  };
}

function buildReadableReason({ feature, personaScore, behaviourRes, urgencyRes, goalRes, isPinned, isDismissed }) {
  if (feature.mandatory) {
    return `${feature.label} is a mandatory core control and remains always accessible.`;
  }
  if (isPinned) {
    return `${feature.label} is prioritized because you explicitly pinned it.`;
  }
  if (isDismissed) {
    return `${feature.label} was deprioritized because you dismissed it.`;
  }

  const reasons = [];
  if (urgencyRes.reasonPart && urgencyRes.score >= 70) {
    reasons.push(urgencyRes.reasonPart);
  }
  if (behaviourRes.reasonPart) {
    reasons.push(behaviourRes.reasonPart);
  }
  if (goalRes.reasonPart && goalRes.score >= 70) {
    reasons.push(goalRes.reasonPart);
  }

  if (reasons.length === 0) {
    if (behaviourRes.isColdStart) {
      return `${feature.label} ranked using persona baseline defaults (cold start, persona score ${personaScore}).`;
    }
    return `${feature.label} ranked from combined persona fit and recent activity.`;
  }

  return `${feature.label} prioritized because ${reasons.join(' and ')}.`;
}

export function rankEligibleFeatures(eligibleFeatures, financialContext, options = {}) {
  const persona = financialContext.identity.persona;
  const pinnedSet = new Set(financialContext.intent.pinnedFeatures || []);
  const dismissedSet = new Set(financialContext.intent.dismissedFeatures || []);
  const previousOrder = Array.isArray(options.previousOrder) ? options.previousOrder : [];
  const prevIndexMap = new Map(previousOrder.map((id, idx) => [id, idx]));

  const scored = eligibleFeatures.map((feature) => {
    const personaScore = clamp0to100(feature.personaAffinity?.[persona] ?? 50);
    const behaviourRes = computeBehaviourComponent(feature, financialContext);
    const urgencyRes = computeUrgencyComponent(feature, financialContext);
    const goalRes = computeGoalComponent(feature, financialContext);

    const baseScore =
      personaScore * RANKING_WEIGHTS.personaRelevance +
      behaviourRes.score * RANKING_WEIGHTS.behaviour +
      urgencyRes.score * RANKING_WEIGHTS.urgency +
      goalRes.score * RANKING_WEIGHTS.goalRelevance;

    const isPinned = Boolean(
      pinnedSet.has(feature.id) || (feature.quickActionId && pinnedSet.has(feature.quickActionId))
    );
    const isDismissed = Boolean(
      !feature.mandatory &&
        (dismissedSet.has(feature.id) ||
          (feature.quickActionId && dismissedSet.has(feature.quickActionId)))
    );

    // Preference overrides adjust sorting while preserving pure component visibility
    const effectiveScore = clamp0to100(
      isDismissed ? baseScore * 0.25 : isPinned ? Math.min(100, baseScore + 25) : baseScore
    );

    const reason = buildReadableReason({
      feature,
      personaScore,
      behaviourRes,
      urgencyRes,
      goalRes,
      isPinned,
      isDismissed
    });

    return {
      featureId: feature.id,
      quickActionId: feature.quickActionId || null,
      moduleId: feature.moduleId || null,
      kind: feature.kind,
      label: feature.label,
      mandatory: Boolean(feature.mandatory),
      isPinned,
      isDismissed,
      defaultPriority: feature.defaultPriority,
      score: Math.round(effectiveScore * 100) / 100,
      baseScore: Math.round(baseScore * 100) / 100,
      components: {
        personaRelevance: personaScore,
        behaviour: behaviourRes.score,
        urgency: urgencyRes.score,
        goalRelevance: goalRes.score
      },
      weights: RANKING_WEIGHTS,
      reason
    };
  });

  // Primary deterministic sort
  scored.sort((a, b) => {
    if (a.isPinned !== b.isPinned) return a.isPinned ? -1 : 1;
    if (a.isDismissed !== b.isDismissed) return a.isDismissed ? 1 : -1;
    if (b.score !== a.score) return b.score - a.score;
    if (b.defaultPriority !== a.defaultPriority) return b.defaultPriority - a.defaultPriority;
    return a.featureId.localeCompare(b.featureId);
  });

  // Stability hysteresis pass: avoid swapping adjacent items when score delta < 3 pts
  if (prevIndexMap.size > 0) {
    for (let i = 0; i < scored.length - 1; i++) {
      const curr = scored[i];
      const next = scored[i + 1];
      if (curr.isPinned !== next.isPinned || curr.isDismissed !== next.isDismissed) continue;

      const prevCurr = prevIndexMap.get(curr.featureId);
      const prevNext = prevIndexMap.get(next.featureId);
      if (
        typeof prevCurr === 'number' &&
        typeof prevNext === 'number' &&
        prevCurr > prevNext &&
        Math.abs(curr.score - next.score) < STABILITY_HYSTERESIS_POINTS
      ) {
        scored[i] = next;
        scored[i + 1] = curr;
      }
    }
  }

  return scored;
}
