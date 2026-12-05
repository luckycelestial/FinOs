// Financial Data Provider (Demo-Only)
// Bridges repository financial snapshots & client-submitted demo snapshots
// without treating browser-submitted balances as authoritative ledger records.

import { toPaise } from '../domain/money.js';
import { normalizeTransaction, buildWeeklyCategoryView } from '../domain/transactionService.js';
import { trainTextAmountModel } from '../domain/categorizationEngine.js';

export class DemoFinancialProvider {
  constructor(profileRepo, eventRepo) {
    this.profileRepo = profileRepo;
    this.eventRepo = eventRepo;
  }

  async getProfileAndData(profileId) {
    const profile = await this.profileRepo.getProfileById(profileId);
    if (!profile) return null;

    const financialSnapshot = await this.profileRepo.getFinancialSnapshot(profileId);
    const events = await this.eventRepo.listEventsByProfile(profileId);
    const previousOrder = await this.profileRepo.getLastRankedOrder(profileId);
    const approvals = (await this.profileRepo.listApprovals?.(profileId)) || [];
    const learnedRules = (await this.profileRepo.getLearnedRules?.(profileId)) || {};
    const categoryDecisions = (await this.profileRepo.listCategoryDecisions?.(profileId)) || [];
    const decisionsByTxn = (await this.profileRepo.getLatestDecisionsByTxn?.(profileId)) || {};
    const feedbackExamples = (await this.profileRepo.getFeedbackExamples?.(profileId)) || [];
    const feedbackModel = feedbackExamples.length > 0 ? trainTextAmountModel(feedbackExamples) : null;
    const weeklyAgg = (await this.profileRepo.getAggregates?.(profileId))?.weekly ||
      buildWeeklyCategoryView(financialSnapshot.transactions || [], decisionsByTxn);

    return {
      profile,
      financialSnapshot,
      events,
      previousOrder,
      approvals,
      learnedRules,
      categoryDecisions,
      decisionsByTxn,
      feedbackModel,
      weeklyView: weeklyAgg
    };
  }

  async applyValidatedDemoSnapshot(profileId, clientSnapshot) {
    const current = await this.profileRepo.getFinancialSnapshot(profileId);
    if (!current) return null;

    const normalizedTransactions = Array.isArray(clientSnapshot.transactions)
      ? clientSnapshot.transactions.map((t) =>
          normalizeTransaction(
            {
              ...t,
              amountPaise:
                typeof t.amountPaise === 'number' ? t.amountPaise : toPaise(t.amount || 0),
              ingestionSource: t.ingestionSource || 'manual_sync'
            },
            { profileId }
          )
        )
      : current.transactions;

    const mergedModules = {
      ...current.modules,
      ...(clientSnapshot.modules || {})
    };

    const balancePaise =
      typeof clientSnapshot.balancePaise === 'number'
        ? Math.max(0, Math.round(clientSnapshot.balancePaise))
        : current.balancePaise;

    return this.profileRepo.saveDemoSnapshot(profileId, {
      balancePaise,
      transactions: normalizedTransactions,
      modules: mergedModules,
      demoClientSubmitted: true
    });
  }
}
