// Financial Context Engine (Pure JS — Zero Express/Browser Imports)
// Evaluates four dimensions: Identity, Behaviour, Context, Intent.

import { toPaise } from './money.js';
import { buildWeeklyCategoryView } from './transactionService.js';

function normalizeCategory(raw) {
  return String(raw || '').trim().toLowerCase();
}

export function buildFinancialContext({
  profile,
  financialSnapshot,
  events = [],
  decisionsByTxn = {},
  weeklyView = null,
  now = new Date()
}) {
  const nowMs = now instanceof Date ? now.getTime() : Date.parse(now);
  const completedDebits = (financialSnapshot.transactions || []).filter((txn) => {
    const s = txn.status || 'successful';
    return (
      txn.type === 'debit' &&
      (s === 'successful' || s === 'completed') &&
      txn.entityId !== 'internal_transfer' &&
      txn.entityType !== 'internal_transfer'
    );
  });

  const derivedWeeklyView =
    weeklyView || buildWeeklyCategoryView(financialSnapshot.transactions || [], decisionsByTxn);

  // Aggregate transaction-category frequency and spending totals (in integer paise)
  const categoryStats = {};
  let totalDiscretionarySpendPaise = 0;

  for (const txn of completedDebits) {
    const amountPaise =
      typeof txn.amountPaise === 'number' ? txn.amountPaise : toPaise(txn.amount || 0);
    const cat = txn.category || 'General';
    const key = normalizeCategory(cat);

    if (!categoryStats[key]) {
      categoryStats[key] = {
        category: cat,
        count: 0,
        totalPaise: 0
      };
    }
    categoryStats[key].count += 1;
    categoryStats[key].totalPaise += amountPaise;
    totalDiscretionarySpendPaise += amountPaise;
  }

  for (const key of Object.keys(categoryStats)) {
    const stat = categoryStats[key];
    stat.spendShare =
      totalDiscretionarySpendPaise > 0
        ? Math.round((stat.totalPaise / totalDiscretionarySpendPaise) * 100)
        : 0;
  }

  // Aggregate recency-weighted feature usage from deduplicated events
  const featureUsage = {};
  for (const ev of events) {
    if (!ev.featureId) continue;
    const multiplier = typeof ev.rankingWeightMultiplier === 'number' ? ev.rankingWeightMultiplier : 1;
    if (multiplier <= 0) continue;

    const evMs = Date.parse(ev.timestamp);
    const ageHours = Number.isFinite(evMs) ? Math.max(0, (nowMs - evMs) / 3_600_000) : 48;
    const recencyWeight = ageHours <= 24 ? 1.0 : ageHours <= 168 ? 0.6 : 0.3;

    if (!featureUsage[ev.featureId]) {
      featureUsage[ev.featureId] = {
        rawCount: 0,
        weightedScore: 0,
        lastUsedAt: ev.timestamp
      };
    }
    featureUsage[ev.featureId].rawCount += 1;
    featureUsage[ev.featureId].weightedScore += recencyWeight * multiplier;
    if (ev.timestamp > featureUsage[ev.featureId].lastUsedAt) {
      featureUsage[ev.featureId].lastUsedAt = ev.timestamp;
    }
  }

  const balancePaise =
    typeof financialSnapshot.balancePaise === 'number'
      ? financialSnapshot.balancePaise
      : toPaise(financialSnapshot.balance || 0);

  return {
    profileId: profile.profileId,
    evaluatedAt: new Date(nowMs).toISOString(),
    identity: {
      persona: profile.identity.persona,
      roles: profile.identity.roles || [profile.identity.persona],
      ageGroup: profile.identity.ageGroup || null,
      occupation: profile.identity.occupation || '',
      responsibilities: profile.identity.responsibilities || []
    },
    behaviour: {
      totalEvents: events.length,
      totalCompletedDebits: completedDebits.length,
      totalDiscretionarySpendPaise,
      categoryStats,
      featureUsage,
      recentActions: events.slice(0, 8).map((e) => ({
        eventId: e.eventId,
        eventType: e.eventType,
        featureId: e.featureId,
        timestamp: e.timestamp
      }))
    },
    context: {
      balancePaise,
      modules: financialSnapshot.modules || {},
      transactions: financialSnapshot.transactions || [],
      weeklyView: derivedWeeklyView
    },
    intent: {
      goals: profile.intent?.goals || [],
      priorities: profile.intent?.priorities || [],
      pinnedFeatures: profile.intent?.pinnedFeatures || [],
      dismissedFeatures: profile.intent?.dismissedFeatures || []
    }
  };
}
