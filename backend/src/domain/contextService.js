// Pure SDK-ready Financial Context Service (Zero Express/HTTP Imports)

import { FEATURE_REGISTRY, isFeatureEligible } from './featureRegistry.js';
import { buildFinancialContext } from './contextEngine.js';
import { rankEligibleFeatures } from './rankingEngine.js';
import { generateFinancialInsights } from './insightEngine.js';

export function evaluateProfileDashboard({
  profile,
  financialSnapshot,
  events = [],
  decisionsByTxn = {},
  weeklyView = null,
  configVersion = '2026.12.1',
  previousOrder = [],
  now = new Date()
}) {
  const financialContext = buildFinancialContext({
    profile,
    financialSnapshot,
    events,
    decisionsByTxn,
    weeklyView,
    now
  });

  const eligibleFeatures = [];
  const ineligibleFeatures = [];

  for (const feature of FEATURE_REGISTRY) {
    const check = isFeatureEligible(feature, profile, financialSnapshot);
    if (check.eligible) {
      eligibleFeatures.push(feature);
    } else {
      ineligibleFeatures.push({
        featureId: feature.id,
        reason: check.reason
      });
    }
  }

  const rankedFeatures = rankEligibleFeatures(eligibleFeatures, financialContext, {
    previousOrder
  });

  const rankedQuickActionIds = [];
  const seenQa = new Set();
  for (const item of rankedFeatures) {
    if (item.quickActionId && !seenQa.has(item.quickActionId)) {
      seenQa.add(item.quickActionId);
      rankedQuickActionIds.push(item.quickActionId);
    }
  }

  // Ensure mandatory scan_pay always appears in quick actions when eligible
  if (
    eligibleFeatures.some((f) => f.id === 'scan_pay') &&
    !rankedQuickActionIds.includes('scan_pay')
  ) {
    rankedQuickActionIds.unshift('scan_pay');
  }

  const rankedModuleIds = rankedFeatures
    .filter((item) => Boolean(item.moduleId))
    .map((item) => item.moduleId);

  const insights = generateFinancialInsights(financialContext, { now });

  const mandatoryFeatures = eligibleFeatures
    .filter((f) => f.mandatory)
    .map((f) => f.id);

  const relevanceScores = {};
  const rankingExplanations = {};
  for (const item of rankedFeatures) {
    relevanceScores[item.featureId] = item.score;
    rankingExplanations[item.featureId] = {
      score: item.score,
      baseScore: item.baseScore,
      components: item.components,
      weights: item.weights,
      reason: item.reason,
      isPinned: item.isPinned,
      isDismissed: item.isDismissed,
      mandatory: item.mandatory
    };
  }

  return {
    demoOnly: true,
    configVersion,
    profileId: profile.profileId,
    persona: profile.identity.persona,
    evaluatedAt: financialContext.evaluatedAt,
    financialContext,
    rankedQuickActionIds,
    rankedModuleIds,
    insights,
    relevanceScores,
    rankingExplanations,
    rankedFeatures,
    ineligibleFeatures,
    mandatoryFeatures,
    pinnedFeatures: [...(profile.intent?.pinnedFeatures || [])],
    dismissedFeatures: [...(profile.intent?.dismissedFeatures || [])]
  };
}
