import express from 'express';
import { FEATURE_REGISTRY } from '../domain/featureRegistry.js';
import { evaluateEventForIngestion } from '../domain/behaviourTracker.js';
import { evaluateProfileDashboard } from '../domain/contextService.js';
import { assessPayment } from '../domain/preflightEngine.js';
import { generateFinancialForecast } from '../domain/forecastEngine.js';
import {
  createApprovalRecord,
  resolveApprovalRecord,
  verifyAndConsumeApproval
} from '../domain/approvalService.js';
import {
  categorizeTransaction,
  summarizeEntityExpenses,
  buildCategoryDecisionRecord
} from '../domain/categorizationEngine.js';
import { detectTransactionAnomalies } from '../domain/anomalyEngine.js';
import { answerFinancialQuestion } from '../domain/assistantService.js';
import {
  queryTransactions,
  recordNewTransaction,
  applyStatusTransition,
  createRefundOrReversal,
  exportTransactionsCsv,
  BANK_ACCOUNTS_BY_PROFILE
} from '../domain/transactionService.js';
import { ContextCacheManager } from '../domain/contextCache.js';
import { processOutboxBatch, getOutboxStats } from '../domain/outboxWorker.js';
import { runDataMinimization } from '../domain/dataMinimization.js';
import { archiveColdTransactions } from '../domain/archivalExporter.js';
import { MetricsCollector } from '../domain/metricsCollector.js';
import {
  requireAuth,
  requirePermission,
  requireProfileAccess
} from '../security/authMiddleware.js';
import { PERMISSIONS } from '../security/permissions.js';
import { rotateAndReencryptWorkspace } from '../security/keyRotationWorker.js';
import { DATA_CLASSIFICATION_REGISTRY } from '../security/dataClassification.js';
import { validate } from '../middleware/validate.js';
import { HttpError } from '../middleware/errorHandler.js';
import {
  profileParamsSchema,
  txnParamsSchema,
  updatePreferencesSchema,
  updateProfileSettingsSchema,
  ingestEventSchema,
  demoSnapshotSchema,
  dashboardResponseSchema,
  assessPaymentSchema,
  forecastScenarioSchema,
  createApprovalSchema,
  resolveApprovalSchema,
  completeApprovalSchema,
  categorizeTransactionSchema,
  learnCategoryRuleSchema,
  assistantQuerySchema,
  transactionFilterQuerySchema,
  createTransactionSchema,
  updateTransactionPatchSchema,
  transitionStatusSchema,
  refundTransactionSchema,
  onboardUserSchema,
  addFamilyGraphSchema,
  addBusinessPartySchema
} from '../schemas/apiSchemas.js';

function asyncHandler(fn) {
  return (req, res, next) => Promise.resolve(fn(req, res, next)).catch(next);
}

export function createV1Router({ profileRepo, eventRepo, graphRepo, financialProvider, authService, keyManager, metrics: injectedMetrics, configVersion }) {
  const router = express.Router();
  const approvalSubscribers = new Set();
  const contextCache = new ContextCacheManager({ maxEntries: 200, ttlMs: 60_000 });
  const metrics = injectedMetrics || new MetricsCollector();
  const guardAuth = requireAuth(authService);
  const guardProfile = (extractor = (req) => req.params.profileId) => requireProfileAccess(authService, extractor);
  const guardPerm = (perm) => requirePermission(authService, perm);

  async function getOrComputeForecast(bundle) {
    const pid = bundle.profile.profileId;
    const saved = await profileRepo.getSavedForecast?.(pid);
    if (saved) return saved;
    const computed = generateFinancialForecast({
      profile: bundle.profile,
      financialSnapshot: bundle.financialSnapshot,
      decisionsByTxn: bundle.decisionsByTxn || {},
      weeklyView: bundle.weeklyView || null
    });
    if (typeof profileRepo.saveForecast === 'function') {
      await profileRepo.saveForecast(pid, computed);
    }
    return computed;
  }

  function broadcastApprovalEvent(type, approval) {
    const payload = JSON.stringify({ type, approval, timestamp: new Date().toISOString() });
    for (const sub of approvalSubscribers) {
      if (approval) {
        const allowed = new Set(sub.authorizedProfileIds || []);
        if (!allowed.has(approval.teenProfileId) && !allowed.has(approval.parentProfileId)) {
          continue;
        }
      }
      try {
        sub.res.write(`event: approval_update\ndata: ${payload}\n\n`);
      } catch (_err) {
        approvalSubscribers.delete(sub);
      }
    }
  }

  // 1. Health Check
  router.get(
    '/health',
    asyncHandler(async (_req, res) => {
      let dbConnected = false;
      let neo4jConnected = false;
      if (typeof profileRepo.checkHealth === 'function') {
        try {
          dbConnected = await profileRepo.checkHealth();
        } catch (_err) {
          dbConnected = false;
        }
      }
      if (graphRepo && typeof graphRepo.checkHealth === 'function') {
        try {
          neo4jConnected = await graphRepo.checkHealth();
        } catch (_err) {
          neo4jConnected = false;
        }
      }
      res.json({
        status: 'ok',
        service: 'finos-context-engine',
        demoOnly: true,
        storage: profileRepo.storageType || 'memory',
        databaseConnected: dbConnected,
        graphEngine: graphRepo?.engine || 'memory',
        neo4jConnected,
        configVersion,
        timestamp: new Date().toISOString()
      });
    })
  );

  // 2. List authorized profiles for the authenticated user
  router.get(
    '/profiles',
    guardAuth,
    asyncHandler(async (req, res) => {
      const profiles = await profileRepo.listProfiles();
      const allowed = new Set(req.authContext.authorizedProfileIds || []);
      res.json({
        demoOnly: req.authContext.isDemo,
        profiles: profiles.filter((p) => allowed.has(p.profileId))
      });
    })
  );

  // 3. Get single authorized profile
  router.get(
    '/profiles/:profileId',
    guardAuth,
    guardProfile(),
    validate({ params: profileParamsSchema }),
    asyncHandler(async (req, res) => {
      const profile = await profileRepo.getProfileById(req.params.profileId);
      if (!profile) {
        throw new HttpError(404, `Profile not found: ${req.params.profileId}`);
      }
      res.json({ demoOnly: true, profile });
    })
  );

  // 4. Update user intent preferences (pins, dismissals, priorities, goals)
  router.patch(
    '/profiles/:profileId/preferences',
    guardAuth,
    guardProfile(),
    validate({ params: profileParamsSchema, body: updatePreferencesSchema }),
    asyncHandler(async (req, res) => {
      const updated = await profileRepo.updatePreferences(req.params.profileId, req.body);
      if (!updated) {
        throw new HttpError(404, `Profile not found: ${req.params.profileId}`);
      }
      res.json({ demoOnly: true, profile: updated });
    })
  );

  // 4b. Update editable profile settings (age/controlMode and guardian limits cannot be altered by the user)
  router.patch(
    '/profiles/:profileId/settings',
    guardAuth,
    guardProfile(),
    validate({ params: profileParamsSchema, body: updateProfileSettingsSchema }),
    asyncHandler(async (req, res) => {
      if (typeof profileRepo.updateProfileSettings !== 'function') {
        throw new HttpError(501, 'Profile settings update not supported by active repository');
      }
      const existing = await profileRepo.getProfileById(req.params.profileId);
      if (!existing) {
        throw new HttpError(404, `Profile not found: ${req.params.profileId}`);
      }

      const currentControlMode =
        existing.identity?.controlMode ||
        (existing.identity?.ageGroup === 'below_18' ? 'parental_controlled' : 'own_controlled');

      if (
        (req.body.controlMode && req.body.controlMode !== currentControlMode) ||
        (req.body.ageGroup && req.body.ageGroup !== existing.identity?.ageGroup)
      ) {
        throw new HttpError(403, 'Account age group and control mode are fixed and cannot be changed');
      }

      if (currentControlMode === 'parental_controlled') {
        if (typeof req.body.approvalThreshold === 'number') {
          throw new HttpError(403, 'Guardian approval threshold cannot be modified from a Below 18 account');
        }
        if (Array.isArray(req.body.familyMembers) && req.body.familyMembers.length > 0) {
          throw new HttpError(403, 'Family management is restricted to Above 18 accounts');
        }
      }

      const updated = await profileRepo.updateProfileSettings(req.params.profileId, req.body);
      res.json({ demoOnly: true, profile: updated });
    })
  );

  // 5. Submit validated demo-only client financial snapshot (non-authoritative)
  router.post(
    '/profiles/:profileId/snapshot',
    guardAuth,
    guardProfile(),
    validate({ params: profileParamsSchema, body: demoSnapshotSchema }),
    asyncHandler(async (req, res) => {
      const updated = await financialProvider.applyValidatedDemoSnapshot(
        req.params.profileId,
        req.body
      );
      if (!updated) {
        throw new HttpError(404, `Profile not found: ${req.params.profileId}`);
      }
      await contextCache.invalidate(req.params.profileId, profileRepo);
      res.json({
        demoOnly: true,
        authoritative: false,
        financialSnapshot: updated
      });
    })
  );

  // 6. Ingest behaviour tracking event (validated & deduplicated)
  router.post(
    '/events',
    guardAuth,
    validate({ body: ingestEventSchema }),
    guardProfile((req) => req.body.profileId),
    asyncHandler(async (req, res) => {
      const profile = await profileRepo.getProfileById(req.body.profileId);
      if (!profile) {
        throw new HttpError(404, `Profile not found: ${req.body.profileId}`);
      }

      const existing = await eventRepo.listEventsByProfile(profile.profileId);
      const evaluation = evaluateEventForIngestion(
        { ...req.body, profileId: profile.profileId },
        existing
      );

      if (!evaluation.accepted) {
        if (evaluation.duplicate) metrics.recordRejection('duplicateEvents');
        return res.status(200).json({
          demoOnly: true,
          accepted: false,
          duplicate: Boolean(evaluation.duplicate),
          reason: evaluation.reason,
          event: evaluation.event
        });
      }

      const stored = await eventRepo.appendEvent(evaluation.event);
      await contextCache.invalidate(profile.profileId, profileRepo);
      return res.status(201).json({
        demoOnly: true,
        accepted: true,
        duplicate: false,
        event: stored
      });
    })
  );

  // 7. Get evaluated 4-dimension Financial Context
  router.get(
    '/context/:profileId',
    guardAuth,
    guardProfile(),
    guardPerm(PERMISSIONS.TRANSACTIONS_READ),
    validate({ params: profileParamsSchema }),
    asyncHandler(async (req, res) => {
      const bundle = await financialProvider.getProfileAndData(req.params.profileId);
      if (!bundle) {
        throw new HttpError(404, `Profile not found: ${req.params.profileId}`);
      }
      const evaluation = evaluateProfileDashboard({
        ...bundle,
        configVersion
      });
      res.json({
        demoOnly: true,
        configVersion,
        context: evaluation.financialContext
      });
    })
  );

  // 8. Get ranked adaptive dashboard configuration (response-schema validated + P1 Cached Context)
  router.get(
    '/context/:profileId/dashboard',
    guardAuth,
    guardProfile(),
    guardPerm(PERMISSIONS.TRANSACTIONS_READ),
    validate({ params: profileParamsSchema }),
    asyncHandler(async (req, res) => {
      metrics.recordIntelligence('contextDashboard');
      const resolvedId =
        typeof profileRepo.resolveProfileId === 'function'
          ? profileRepo.resolveProfileId(req.params.profileId)
          : req.params.profileId;

      const cached = await contextCache.get(resolvedId, configVersion, profileRepo);
      if (cached) {
        return res.json(cached.payload);
      }

      const bundle = await financialProvider.getProfileAndData(req.params.profileId);
      if (!bundle) {
        throw new HttpError(404, `Profile not found: ${req.params.profileId}`);
      }
      const evaluation = evaluateProfileDashboard({
        ...bundle,
        configVersion
      });

      const responsePayload = {
        demoOnly: evaluation.demoOnly,
        configVersion: evaluation.configVersion,
        profileId: evaluation.profileId,
        persona: evaluation.persona,
        evaluatedAt: evaluation.evaluatedAt,
        rankedQuickActionIds: evaluation.rankedQuickActionIds,
        rankedModuleIds: evaluation.rankedModuleIds,
        insights: evaluation.insights,
        relevanceScores: evaluation.relevanceScores,
        rankingExplanations: evaluation.rankingExplanations,
        mandatoryFeatures: evaluation.mandatoryFeatures,
        pinnedFeatures: evaluation.pinnedFeatures
      };

      const validated = dashboardResponseSchema.parse(responsePayload);
      await profileRepo.saveLastRankedOrder(
        bundle.profile.profileId,
        evaluation.rankedFeatures.map((f) => f.featureId)
      );
      await contextCache.set(bundle.profile.profileId, configVersion, validated, profileRepo);

      res.json(validated);
    })
  );

  // 9. Get dynamic financial insights
  router.get(
    '/context/:profileId/insights',
    validate({ params: profileParamsSchema }),
    asyncHandler(async (req, res) => {
      const bundle = await financialProvider.getProfileAndData(req.params.profileId);
      if (!bundle) {
        throw new HttpError(404, `Profile not found: ${req.params.profileId}`);
      }
      const evaluation = evaluateProfileDashboard({
        ...bundle,
        configVersion
      });
      res.json({
        demoOnly: true,
        profileId: evaluation.profileId,
        persona: evaluation.persona,
        insights: evaluation.insights
      });
    })
  );

  // 10. Get detailed ranking explanation & component breakdown
  router.get(
    '/context/:profileId/explanation',
    guardAuth,
    guardProfile(),
    guardPerm(PERMISSIONS.TRANSACTIONS_READ),
    validate({ params: profileParamsSchema }),
    asyncHandler(async (req, res) => {
      const bundle = await financialProvider.getProfileAndData(req.params.profileId);
      if (!bundle) {
        throw new HttpError(404, `Profile not found: ${req.params.profileId}`);
      }
      const evaluation = evaluateProfileDashboard({
        ...bundle,
        configVersion
      });
      res.json({
        demoOnly: true,
        profileId: evaluation.profileId,
        persona: evaluation.persona,
        configVersion: evaluation.configVersion,
        rankedFeatures: evaluation.rankedFeatures,
        ineligibleFeatures: evaluation.ineligibleFeatures,
        mandatoryFeatures: evaluation.mandatoryFeatures
      });
    })
  );

  // 11. List centralized feature registry
  router.get('/features', (_req, res) => {
    res.json({
      demoOnly: true,
      count: FEATURE_REGISTRY.length,
      features: FEATURE_REGISTRY
    });
  });

  // 12. Payment Preflight Assessment
  router.post(
    '/payments/assess',
    guardAuth,
    validate({ body: assessPaymentSchema }),
    guardProfile((req) => req.body.profileId),
    guardPerm(PERMISSIONS.TRANSACTIONS_CREATE),
    asyncHandler(async (req, res) => {
      const bundle = await financialProvider.getProfileAndData(req.body.profileId);
      if (!bundle) {
        throw new HttpError(404, `Profile not found: ${req.body.profileId}`);
      }

      const approvalRecord = req.body.approvalId
        ? await profileRepo.getApprovalById(req.body.approvalId)
        : null;
      const forecast = await getOrComputeForecast(bundle);

      const assessment = assessPayment({
        profile: bundle.profile,
        financialSnapshot: bundle.financialSnapshot,
        merchant: req.body.merchant,
        amountPaise: req.body.amountPaise,
        note: req.body.note,
        learnedRules: bundle.learnedRules,
        feedbackModel: bundle.feedbackModel || null,
        categoryBands: forecast?.categoryBands || null,
        approvalRecord,
        paymentIntentId: req.body.paymentIntentId
      });

      res.json({
        demoOnly: true,
        profileId: bundle.profile.profileId,
        ...assessment
      });
    })
  );

  // 13. Financial Future Timeline & Forecast
  router.get(
    '/context/:profileId/forecast',
    guardAuth,
    guardProfile(),
    guardPerm(PERMISSIONS.TRANSACTIONS_READ),
    validate({ params: profileParamsSchema }),
    asyncHandler(async (req, res) => {
      const bundle = await financialProvider.getProfileAndData(req.params.profileId);
      if (!bundle) {
        throw new HttpError(404, `Profile not found: ${req.params.profileId}`);
      }

      const forecast = await getOrComputeForecast(bundle);

      res.json({
        demoOnly: true,
        profileId: bundle.profile.profileId,
        ...forecast
      });
    })
  );

  // 14. Non-mutating Scenario Simulation
  router.post(
    '/context/:profileId/forecast/simulate',
    guardAuth,
    guardProfile(),
    guardPerm(PERMISSIONS.TRANSACTIONS_READ),
    validate({ params: profileParamsSchema, body: forecastScenarioSchema }),
    asyncHandler(async (req, res) => {
      const bundle = await financialProvider.getProfileAndData(req.params.profileId);
      if (!bundle) {
        throw new HttpError(404, `Profile not found: ${req.params.profileId}`);
      }

      const forecast = generateFinancialForecast({
        profile: bundle.profile,
        financialSnapshot: bundle.financialSnapshot,
        decisionsByTxn: bundle.decisionsByTxn || {},
        weeklyView: bundle.weeklyView || null,
        scenario: req.body
      });

      res.json({
        demoOnly: true,
        profileId: bundle.profile.profileId,
        nonMutating: true,
        ...forecast
      });
    })
  );

  // 15. Statistical Anomaly Detection Alerts (reads shared stored forecast bands)
  router.get(
    '/context/:profileId/anomalies',
    guardAuth,
    guardProfile(),
    guardPerm(PERMISSIONS.TRANSACTIONS_READ),
    validate({ params: profileParamsSchema }),
    asyncHandler(async (req, res) => {
      const bundle = await financialProvider.getProfileAndData(req.params.profileId);
      if (!bundle) {
        throw new HttpError(404, `Profile not found: ${req.params.profileId}`);
      }

      const forecast = await getOrComputeForecast(bundle);
      const result = detectTransactionAnomalies({
        transactions: bundle.financialSnapshot.transactions,
        profileId: bundle.profile.profileId,
        forecast,
        categoryBands: forecast?.categoryBands || null,
        weeklyView: bundle.weeklyView || null
      });

      res.json({
        demoOnly: true,
        profileId: bundle.profile.profileId,
        ...result
      });
    })
  );

  // 16. Real-Time Parental Approval Stream (SSE - Authenticated & Scoped)
  router.get('/approvals/stream', guardAuth, (req, res) => {
    res.setHeader('Content-Type', 'text/event-stream');
    res.setHeader('Cache-Control', 'no-cache');
    res.setHeader('Connection', 'keep-alive');
    res.flushHeaders?.();
    res.write(`event: connected\ndata: ${JSON.stringify({ ok: true, demoOnly: req.authContext.isDemo })}\n\n`);

    const sub = { res, authorizedProfileIds: req.authContext.authorizedProfileIds };
    approvalSubscribers.add(sub);
    req.on('close', () => {
      approvalSubscribers.delete(sub);
    });
  });

  // 17. List Approvals (Scoped to authorized profiles)
  router.get(
    '/approvals',
    guardAuth,
    asyncHandler(async (req, res) => {
      const profileId = req.query.profileId ? String(req.query.profileId) : null;
      const allowed = new Set(req.authContext.authorizedProfileIds || []);
      if (profileId && !allowed.has(profileRepo.resolveProfileId?.(profileId) || profileId)) {
        throw new HttpError(403, 'Forbidden: profile not in your authorized workspaces.');
      }
      const approvals = await profileRepo.listApprovals(profileId);
      res.json({
        demoOnly: req.authContext.isDemo,
        approvals: approvals.filter((a) => allowed.has(a.teenProfileId) || allowed.has(a.parentProfileId))
      });
    })
  );

  // 18. Create Parental Approval Request
  router.post(
    '/approvals',
    guardAuth,
    validate({ body: createApprovalSchema }),
    guardProfile((req) => req.body.teenProfileId),
    guardPerm(PERMISSIONS.APPROVALS_REQUEST),
    asyncHandler(async (req, res) => {
      const teen = await profileRepo.getProfileById(req.body.teenProfileId);
      const parent = await profileRepo.getProfileById(req.body.parentProfileId);
      if (!teen || !parent) {
        throw new HttpError(404, 'Teenager or parent profile not found.');
      }

      const record = createApprovalRecord({
        teenProfileId: teen.profileId,
        parentProfileId: parent.profileId,
        paymentIntentId: req.body.paymentIntentId,
        merchant: req.body.merchant,
        amountPaise: req.body.amountPaise,
        note: req.body.note
      });

      const saved = await profileRepo.saveApproval(record);
      broadcastApprovalEvent('created', saved);

      res.status(201).json({ demoOnly: true, approval: saved });
    })
  );

  // 19. Resolve Parental Approval (Approve / Decline)
  router.post(
    '/approvals/:requestId/resolve',
    guardAuth,
    validate({ body: resolveApprovalSchema }),
    guardPerm(PERMISSIONS.APPROVALS_DECIDE),
    guardProfile((req) => req.body.actorProfileId),
    asyncHandler(async (req, res) => {
      const existing = await profileRepo.getApprovalById(req.params.requestId);
      if (!existing) {
        throw new HttpError(404, `Approval request not found: ${req.params.requestId}`);
      }

      const actorProfile = await profileRepo.getProfileById(req.body.actorProfileId);
      if (!actorProfile) {
        throw new HttpError(404, `Actor profile not found: ${req.body.actorProfileId}`);
      }

      const resolution = resolveApprovalRecord(existing, {
        actorProfile,
        decision: req.body.decision,
        resolutionNote: req.body.resolutionNote
      });

      if (!resolution.ok) {
        if (resolution.record) {
          await profileRepo.saveApproval(resolution.record);
        }
        throw new HttpError(resolution.status, resolution.error);
      }

      const saved = await profileRepo.saveApproval(resolution.record);
      broadcastApprovalEvent('resolved', saved);

      res.json({ demoOnly: true, approval: saved });
    })
  );

  // 20. Verify & Consume Approved Payment Intent (Prevents Replay)
  router.post(
    '/approvals/:requestId/complete',
    guardAuth,
    guardPerm(PERMISSIONS.TRANSACTIONS_CREATE),
    validate({ body: completeApprovalSchema }),
    asyncHandler(async (req, res) => {
      const existing = await profileRepo.getApprovalById(req.params.requestId);
      if (!existing) {
        throw new HttpError(404, `Approval request not found: ${req.params.requestId}`);
      }

      const verification = verifyAndConsumeApproval(existing, req.body);
      if (!verification.ok) {
        throw new HttpError(409, verification.reason);
      }

      const saved = await profileRepo.saveApproval(verification.record);
      broadcastApprovalEvent('completed', saved);

      res.json({ demoOnly: true, approval: saved });
    })
  );

  // 21. Transaction Categorization & Entity Separation
  router.post(
    '/transactions/categorize',
    guardAuth,
    validate({ body: categorizeTransactionSchema }),
    guardProfile((req) => req.body.profileId),
    asyncHandler(async (req, res) => {
      const bundle = await financialProvider.getProfileAndData(req.body.profileId);
      if (!bundle) {
        throw new HttpError(404, `Profile not found: ${req.body.profileId}`);
      }

      const result = categorizeTransaction({
        merchant: req.body.merchant,
        note: req.body.note,
        amountPaise: req.body.amountPaise,
        existingCategory: req.body.existingCategory,
        profile: bundle.profile,
        learnedRules: bundle.learnedRules,
        feedbackModel: bundle.feedbackModel || null,
        txnType: req.body.txnType || null
      });

      const entitySummary = summarizeEntityExpenses(
        bundle.financialSnapshot.transactions,
        bundle.decisionsByTxn || {}
      );
      res.json({
        demoOnly: true,
        profileId: bundle.profile.profileId,
        categorization: result,
        entitySummary
      });
    })
  );

  // 22. Learn User Category / Entity Correction
  router.post(
    '/transactions/learn',
    guardAuth,
    validate({ body: learnCategoryRuleSchema }),
    guardProfile((req) => req.body.profileId),
    asyncHandler(async (req, res) => {
      const profile = await profileRepo.getProfileById(req.body.profileId);
      if (!profile) {
        throw new HttpError(404, `Profile not found: ${req.body.profileId}`);
      }

      const rules = await profileRepo.saveLearnedRule(profile.profileId, {
        merchantKey: req.body.merchantKey,
        category: req.body.category,
        entityType: req.body.entityType,
        txnId: req.body.txnId,
        merchantName: req.body.merchantName,
        note: req.body.note,
        amountPaise: req.body.amountPaise
      });
      await contextCache.invalidate(profile.profileId, profileRepo);

      res.json({
        demoOnly: true,
        profileId: profile.profileId,
        learnedRules: rules
      });
    })
  );

  // 23. Context-Aware Financial Assistant
  router.post(
    '/assistant/query',
    guardAuth,
    validate({ body: assistantQuerySchema }),
    guardProfile((req) => req.body.profileId),
    guardPerm(PERMISSIONS.TRANSACTIONS_READ),
    asyncHandler(async (req, res) => {
      const bundle = await financialProvider.getProfileAndData(req.body.profileId);
      if (!bundle) {
        throw new HttpError(404, `Profile not found: ${req.body.profileId}`);
      }

      const businessGraph = graphRepo
        ? await graphRepo.getBusinessGraph(bundle.profile.profileId).catch(() => null)
        : null;

      const result = await answerFinancialQuestion({
        question: req.body.question,
        profile: bundle.profile,
        financialSnapshot: bundle.financialSnapshot,
        events: bundle.events,
        approvals: bundle.approvals,
        learnedRules: bundle.learnedRules,
        businessGraph
      });

      res.json({
        demoOnly: true,
        profileId: bundle.profile.profileId,
        ...result
      });
    })
  );

  // 24. Reset Demo Repository State (For Reproducible Hackathon Demos)
  router.post(
    '/demo/reset',
    guardAuth,
    asyncHandler(async (req, res) => {
      if (!req.authContext.isDemo && !req.authContext.isInfraAdmin) {
        throw new HttpError(403, 'Demo reset is restricted to isolated demo sessions');
      }
      await profileRepo.resetAll?.();
      broadcastApprovalEvent('reset', null);
      res.json({
        demoOnly: true,
        reset: true,
        timestamp: new Date().toISOString()
      });
    })
  );

  // =========================================================================
  // IF-01: Unified Transaction History & Payment Status Endpoints
  // =========================================================================

  // 25. List & filter profile transactions with summary and facets (P0: DB-level pagination when supported)
  router.get(
    '/transactions/:profileId',
    guardAuth,
    guardProfile(),
    guardPerm(PERMISSIONS.TRANSACTIONS_READ),
    validate({ params: profileParamsSchema, query: transactionFilterQuerySchema }),
    asyncHandler(async (req, res) => {
      if (
        typeof profileRepo.getProfileHeader === 'function' &&
        typeof profileRepo.queryTransactionsPaginated === 'function'
      ) {
        const header = await profileRepo.getProfileHeader(req.params.profileId);
        if (!header) {
          throw new HttpError(404, `Profile not found: ${req.params.profileId}`);
        }
        const result = await profileRepo.queryTransactionsPaginated(header.profileId, req.query);
        return res.json({
          demoOnly: true,
          profileId: header.profileId,
          balancePaise: header.balancePaise,
          bankAccounts: BANK_ACCOUNTS_BY_PROFILE[header.profileId] || [],
          transactions: result.items,
          totalCount: result.totalCount,
          page: result.page,
          limit: result.limit,
          hasMore: result.hasMore,
          summary: result.summary,
          facets: result.facets
        });
      }

      const profile = await profileRepo.getProfileById(req.params.profileId);
      if (!profile) {
        throw new HttpError(404, `Profile not found: ${req.params.profileId}`);
      }
      const snapshot = await profileRepo.getFinancialSnapshot(profile.profileId);
      const result = queryTransactions(snapshot.transactions || [], req.query);

      res.json({
        demoOnly: true,
        profileId: profile.profileId,
        balancePaise: snapshot.balancePaise,
        bankAccounts: BANK_ACCOUNTS_BY_PROFILE[profile.profileId] || [],
        transactions: result.items,
        totalCount: result.totalCount,
        page: result.page,
        limit: result.limit,
        hasMore: result.hasMore,
        summary: result.summary,
        facets: result.facets
      });
    })
  );

  // 26. Export filtered transactions for a single profile as CSV (formula-injection protected)
  router.get(
    '/transactions/:profileId/export',
    guardAuth,
    guardProfile(),
    guardPerm(PERMISSIONS.REPORTS_EXPORT),
    validate({ params: profileParamsSchema, query: transactionFilterQuerySchema }),
    asyncHandler(async (req, res) => {
      const profile = await profileRepo.getProfileById(req.params.profileId);
      if (!profile) {
        throw new HttpError(404, `Profile not found: ${req.params.profileId}`);
      }
      const snapshot = await profileRepo.getFinancialSnapshot(profile.profileId);
      const result = queryTransactions(snapshot.transactions || [], {
        ...req.query,
        page: 1,
        limit: 200
      });
      const csv = exportTransactionsCsv(result.allFiltered);

      res.setHeader('Content-Type', 'text/csv; charset=utf-8');
      res.setHeader(
        'Content-Disposition',
        `attachment; filename="finos-${profile.profileId}-transactions.csv"`
      );
      res.send(csv);
    })
  );

  // 27. Get single transaction detail
  router.get(
    '/transactions/:profileId/:txnId',
    guardAuth,
    guardProfile(),
    guardPerm(PERMISSIONS.TRANSACTIONS_READ),
    validate({ params: txnParamsSchema }),
    asyncHandler(async (req, res) => {
      const profile = await profileRepo.getProfileById(req.params.profileId);
      if (!profile) {
        throw new HttpError(404, `Profile not found: ${req.params.profileId}`);
      }
      const txn = await profileRepo.getTransactionById(profile.profileId, req.params.txnId);
      if (!txn) {
        throw new HttpError(404, `Transaction not found: ${req.params.txnId}`);
      }
      res.json({ demoOnly: true, transaction: txn });
    })
  );

  // 28. Record a new simulated transaction (idempotent + insufficient funds guard)
  router.post(
    '/transactions/:profileId',
    guardAuth,
    guardProfile(),
    guardPerm(PERMISSIONS.TRANSACTIONS_CREATE),
    validate({ params: profileParamsSchema, body: createTransactionSchema }),
    asyncHandler(async (req, res) => {
      const profile = await profileRepo.getProfileById(req.params.profileId);
      if (!profile) {
        throw new HttpError(404, `Profile not found: ${req.params.profileId}`);
      }
      const bundle = await financialProvider.getProfileAndData(profile.profileId);
      const snapshot = bundle.financialSnapshot;
      const existing = snapshot.transactions || [];
      const bankList = BANK_ACCOUNTS_BY_PROFILE[profile.profileId] || [];
      const bank = bankList.find((b) => b.bankAccountId === req.body.bankAccountId) || bankList[0];

      const catDecision = categorizeTransaction({
        merchant: req.body.merchant,
        note: req.body.note,
        amountPaise: req.body.amountPaise,
        existingCategory: req.body.category,
        profile,
        learnedRules: bundle.learnedRules,
        feedbackModel: bundle.feedbackModel || null,
        txnType: req.body.type,
        existingEntity: req.body.entityId || null
      });
      const resolvedCat =
        req.body.category && !['General', 'UPI Transfer'].includes(req.body.category)
          ? req.body.category
          : catDecision.category;
      const resolvedEntity = req.body.entityId || catDecision.entityType;

      const rec = recordNewTransaction({
        rawTxn: {
          ...req.body,
          category: resolvedCat,
          entityId: resolvedEntity,
          entityType: resolvedEntity,
          ambiguous: catDecision.ambiguous,
          profileId: profile.profileId,
          bankAccountId: bank?.bankAccountId,
          bankAccountLabel: bank?.label,
          ingestionSource: 'finos_demo_checkout'
        },
        existingTransactions: existing,
        balancePaise: snapshot.balancePaise
      });

      if (!rec.ok) {
        throw new HttpError(rec.statusCode, rec.error);
      }

      if (!rec.duplicate) {
        if (typeof profileRepo.appendTransactionIncremental === 'function') {
          await profileRepo.appendTransactionIncremental(
            profile.profileId,
            rec.transaction,
            rec.nextBalancePaise
          );
        } else {
          await profileRepo.saveTransactionsAndBalance(
            profile.profileId,
            [rec.transaction, ...existing],
            rec.nextBalancePaise
          );
        }
        if (typeof profileRepo.saveCategoryDecision === 'function') {
          const decisionRecord = buildCategoryDecisionRecord({
            profileId: profile.profileId,
            txnId: rec.transaction.txnId,
            prediction: {
              ...catDecision,
              category: resolvedCat,
              entityType: resolvedEntity
            }
          });
          await profileRepo.saveCategoryDecision(profile.profileId, decisionRecord);
        }
        await contextCache.invalidate(profile.profileId, profileRepo);

        if (rec.transaction.status === 'successful') {
          const evEval = evaluateEventForIngestion(
            {
              eventId: `txn_ev_${rec.transaction.txnId}`,
              profileId: profile.profileId,
              eventType: 'payment_completed',
              featureId: 'scan_pay',
              timestamp: rec.transaction.timestamp,
              metadata: {
                category: rec.transaction.category,
                paymentSource: rec.transaction.paymentSource,
                amountPaise: rec.transaction.amountPaise
              }
            },
            await eventRepo.listEventsByProfile(profile.profileId)
          );
          if (evEval.accepted) {
            await eventRepo.appendEvent(evEval.event);
          }
        }
      }

      res.status(rec.duplicate ? 200 : 201).json({
        demoOnly: true,
        duplicate: rec.duplicate,
        transaction: rec.transaction,
        balancePaise: rec.nextBalancePaise
      });
    })
  );

  // 29. Update transaction note or category (never mutates amount/UTR)
  router.patch(
    '/transactions/:profileId/:txnId',
    guardAuth,
    guardProfile(),
    guardPerm(PERMISSIONS.TRANSACTIONS_CREATE),
    validate({ params: txnParamsSchema, body: updateTransactionPatchSchema }),
    asyncHandler(async (req, res) => {
      const profile = await profileRepo.getProfileById(req.params.profileId);
      if (!profile) {
        throw new HttpError(404, `Profile not found: ${req.params.profileId}`);
      }
      const updated = await profileRepo.updateTransactionFields(
        profile.profileId,
        req.params.txnId,
        req.body
      );
      if (!updated) {
        throw new HttpError(404, `Transaction not found: ${req.params.txnId}`);
      }
      if (req.body.category && (updated.merchant?.upiId || updated.merchant?.name)) {
        await profileRepo.saveLearnedRule(profile.profileId, {
          merchantKey: updated.merchant.upiId || updated.merchant.name,
          category: updated.category,
          entityType: updated.entityId,
          merchantName: updated.merchant?.name || '',
          note: updated.note || '',
          amountPaise: updated.amountPaise || 0
        });
      }
      await contextCache.invalidate(profile.profileId, profileRepo);
      const refreshed = (await profileRepo.getTransactionById(profile.profileId, updated.txnId)) || updated;
      res.json({ demoOnly: true, transaction: refreshed });
    })
  );

  // 30. Transition payment status (validates state machine + updates balance once)
  router.post(
    '/transactions/:profileId/:txnId/status',
    guardAuth,
    guardProfile(),
    guardPerm(PERMISSIONS.TRANSACTIONS_CREATE),
    validate({ params: txnParamsSchema, body: transitionStatusSchema }),
    asyncHandler(async (req, res) => {
      const profile = await profileRepo.getProfileById(req.params.profileId);
      if (!profile) {
        throw new HttpError(404, `Profile not found: ${req.params.profileId}`);
      }
      const snapshot = await profileRepo.getFinancialSnapshot(profile.profileId);
      const txns = snapshot.transactions || [];
      const idx = txns.findIndex((t) => t.txnId === req.params.txnId);
      if (idx === -1) {
        throw new HttpError(404, `Transaction not found: ${req.params.txnId}`);
      }

      const result = applyStatusTransition({
        transaction: txns[idx],
        nextStatus: req.body.status,
        balancePaise: snapshot.balancePaise,
        reason: req.body.reason
      });
      if (!result.ok) {
        throw new HttpError(result.statusCode, result.error);
      }

      const nextTxns = [...txns];
      nextTxns[idx] = result.transaction;
      await profileRepo.saveTransactionsAndBalance(
        profile.profileId,
        nextTxns,
        result.nextBalancePaise
      );

      res.json({
        demoOnly: true,
        transaction: result.transaction,
        balancePaise: result.nextBalancePaise
      });
    })
  );

  // 31. Refund or reverse a successful debit transaction (single-use)
  router.post(
    '/transactions/:profileId/:txnId/refund',
    guardAuth,
    guardProfile(),
    guardPerm(PERMISSIONS.TRANSACTIONS_CREATE),
    validate({ params: txnParamsSchema, body: refundTransactionSchema }),
    asyncHandler(async (req, res) => {
      const profile = await profileRepo.getProfileById(req.params.profileId);
      if (!profile) {
        throw new HttpError(404, `Profile not found: ${req.params.profileId}`);
      }
      const snapshot = await profileRepo.getFinancialSnapshot(profile.profileId);
      const txns = snapshot.transactions || [];
      const idx = txns.findIndex((t) => t.txnId === req.params.txnId);
      if (idx === -1) {
        throw new HttpError(404, `Transaction not found: ${req.params.txnId}`);
      }

      const refundRes = createRefundOrReversal({
        originalTxn: txns[idx],
        mode: req.body.mode,
        balancePaise: snapshot.balancePaise,
        reason: req.body.reason
      });
      if (!refundRes.ok) {
        throw new HttpError(refundRes.statusCode, refundRes.error);
      }

      const nextTxns = [...txns];
      nextTxns[idx] = refundRes.updatedOriginal;
      nextTxns.unshift(refundRes.refundCreditTxn);

      await profileRepo.saveTransactionsAndBalance(
        profile.profileId,
        nextTxns,
        refundRes.nextBalancePaise
      );

      res.status(201).json({
        demoOnly: true,
        originalTransaction: refundRes.updatedOriginal,
        refundTransaction: refundRes.refundCreditTxn,
        balancePaise: refundRes.nextBalancePaise
      });
    })
  );

  // =========================================================================
  // Unified Onboarding & Neo4j Graph Endpoints (Family + Business)
  // =========================================================================

  router.post(
    '/auth/onboard',
    guardAuth,
    validate({ body: onboardUserSchema }),
    guardProfile((req) => req.body.profileId),
    asyncHandler(async (req, res) => {
      const { profileId, name, upiId, ageGroup, occupation, businessName } = req.body;
      const existing = await profileRepo.getProfileById(profileId);
      if (!existing) {
        throw new HttpError(404, `Profile not found: ${profileId}`);
      }
      const updated = await profileRepo.updateProfileSettings(profileId, {
        displayName: name,
        occupation: occupation || existing.identity?.occupation || 'FinOS Member'
      });
      if (graphRepo) {
        await graphRepo.upsertUserNode({
          profileId: existing.profileId,
          name,
          upiId: upiId || `${name.toLowerCase().replace(/[^a-z0-9]/g, '')}@finos`,
          ageGroup,
          occupation,
          businessName
        });
      }
      res.status(200).json({
        demoOnly: true,
        onboarded: true,
        profile: updated
      });
    })
  );

  router.get(
    '/graph/:profileId/family',
    guardAuth,
    guardProfile(),
    guardPerm(PERMISSIONS.FAMILY_VIEW_SHARED),
    validate({ params: profileParamsSchema }),
    asyncHandler(async (req, res) => {
      if (!graphRepo) throw new HttpError(501, 'Graph repository unavailable');
      const profile = await profileRepo.getProfileById(req.params.profileId);
      const pid = profile?.profileId || req.params.profileId;
      const graph = await graphRepo.getFamilyGraph(pid);
      res.json({ demoOnly: true, ...graph });
    })
  );

  router.post(
    '/graph/:profileId/family',
    guardAuth,
    guardProfile(),
    guardPerm(PERMISSIONS.FAMILY_MANAGE_MEMBERS),
    validate({ params: profileParamsSchema, body: addFamilyGraphSchema }),
    asyncHandler(async (req, res) => {
      if (!graphRepo) throw new HttpError(501, 'Graph repository unavailable');
      const profile = await profileRepo.getProfileById(req.params.profileId);
      const pid = profile?.profileId || req.params.profileId;
      if (profile?.identity?.ageGroup === 'below_18' || profile?.identity?.controlMode === 'parental_controlled') {
        throw new HttpError(403, 'Family graph management requires an Above 18 account');
      }
      const graph = await graphRepo.addFamilyMember(pid, req.body);
      res.status(201).json({ demoOnly: true, ...graph });
    })
  );

  router.delete(
    '/graph/:profileId/family/:memberId',
    guardAuth,
    guardProfile(),
    guardPerm(PERMISSIONS.FAMILY_MANAGE_MEMBERS),
    asyncHandler(async (req, res) => {
      if (!graphRepo) throw new HttpError(501, 'Graph repository unavailable');
      const profile = await profileRepo.getProfileById(req.params.profileId);
      const pid = profile?.profileId || req.params.profileId;
      const graph = await graphRepo.removeFamilyMember(pid, req.params.memberId);
      res.json({ demoOnly: true, ...graph });
    })
  );

  router.get(
    '/graph/:profileId/business',
    guardAuth,
    guardProfile(),
    guardPerm(PERMISSIONS.BUSINESS_READ_FINANCIALS),
    validate({ params: profileParamsSchema }),
    asyncHandler(async (req, res) => {
      if (!graphRepo) throw new HttpError(501, 'Graph repository unavailable');
      const profile = await profileRepo.getProfileById(req.params.profileId);
      const pid = profile?.profileId || req.params.profileId;
      const graph = await graphRepo.getBusinessGraph(pid);
      res.json({ demoOnly: true, ...graph });
    })
  );

  router.post(
    '/graph/:profileId/business/party',
    guardAuth,
    guardProfile(),
    guardPerm(PERMISSIONS.BUSINESS_MANAGE_INVOICES),
    validate({ params: profileParamsSchema, body: addBusinessPartySchema }),
    asyncHandler(async (req, res) => {
      if (!graphRepo) throw new HttpError(501, 'Graph repository unavailable');
      const profile = await profileRepo.getProfileById(req.params.profileId);
      const pid = profile?.profileId || req.params.profileId;
      const graph = await graphRepo.addBusinessParty(pid, req.body);
      res.status(201).json({ demoOnly: true, ...graph });
    })
  );

  router.post(
    '/graph/:profileId/business/party/:partyId/settle',
    guardAuth,
    guardProfile(),
    guardPerm(PERMISSIONS.BUSINESS_MANAGE_INVOICES),
    asyncHandler(async (req, res) => {
      if (!graphRepo) throw new HttpError(501, 'Graph repository unavailable');
      const profile = await profileRepo.getProfileById(req.params.profileId);
      const pid = profile?.profileId || req.params.profileId;
      const graph = await graphRepo.settleBusinessParty(pid, req.params.partyId);
      res.json({ demoOnly: true, ...graph });
    })
  );

  // =========================================================================
  // P0/P1/P2 Scalability & Operational Endpoints
  // =========================================================================

  router.get(
    '/aggregates/:profileId',
    guardAuth,
    guardProfile(),
    guardPerm(PERMISSIONS.TRANSACTIONS_READ),
    validate({ params: profileParamsSchema }),
    asyncHandler(async (req, res) => {
      if (typeof profileRepo.getAggregates !== 'function') {
        return res.json({ demoOnly: true, daily: [], monthly: [] });
      }
      const aggs = await profileRepo.getAggregates(req.params.profileId);
      res.json({ demoOnly: true, ...aggs });
    })
  );

  router.get(
    '/system/outbox/stats',
    guardAuth,
    guardPerm(PERMISSIONS.CONSOLE_ACCESS),
    asyncHandler(async (_req, res) => {
      const stats = await getOutboxStats(profileRepo.pool || null);
      res.json({ demoOnly: true, outbox: stats, contextCache: contextCache.stats() });
    })
  );

  router.post(
    '/system/outbox/process',
    guardAuth,
    guardPerm(PERMISSIONS.CONSOLE_ACCESS),
    asyncHandler(async (_req, res) => {
      const result = await processOutboxBatch(profileRepo.pool || null, { batchSize: 100 });
      res.json({ demoOnly: true, ...result });
    })
  );

  router.post(
    '/system/minimize',
    guardAuth,
    guardPerm(PERMISSIONS.CONSOLE_ACCESS),
    asyncHandler(async (_req, res) => {
      const result = await runDataMinimization(profileRepo.pool || null);
      res.json({ demoOnly: true, ...result });
    })
  );

  router.post(
    '/system/archive',
    guardAuth,
    guardPerm(PERMISSIONS.CONSOLE_ACCESS),
    asyncHandler(async (_req, res) => {
      const result = await archiveColdTransactions(profileRepo.pool || null);
      res.json({ demoOnly: true, ...result });
    })
  );

  // Real measured infrastructure metrics (zero fabricated numbers)
  router.get(
    '/system/metrics',
    guardAuth,
    guardPerm(PERMISSIONS.CONSOLE_ACCESS),
    asyncHandler(async (_req, res) => {
      const pool = profileRepo.pool || null;
      const outbox = await getOutboxStats(pool);
      const cache = contextCache.stats();
      let dbPingMs = null;
      let dbStorageBytes = null;
      let tableCounts = null;
      let aggregationFreshness = null;

      if (pool) {
        const t0 = performance.now();
        await pool.query('SELECT 1');
        dbPingMs = Math.round((performance.now() - t0) * 100) / 100;

        const [sizeRes, cntRes, freshRes] = await Promise.all([
          pool.query('SELECT pg_database_size(current_database())::bigint AS bytes'),
          pool.query(
            `SELECT
               (SELECT COUNT(*)::int FROM finos_profiles) AS profiles,
               (SELECT COUNT(*)::int FROM finos_transactions) AS transactions,
               (SELECT COUNT(*)::int FROM finos_events) AS events,
               (SELECT COUNT(*)::int FROM finos_daily_aggregates) AS daily_aggregates,
               (SELECT COUNT(*)::int FROM finos_monthly_aggregates) AS monthly_aggregates`
          ),
          pool.query('SELECT MAX(updated_at) AS last_updated FROM finos_daily_aggregates')
        ]);
        dbStorageBytes = Number(sizeRes.rows[0]?.bytes || 0);
        tableCounts = cntRes.rows[0] || null;
        aggregationFreshness = freshRes.rows[0]?.last_updated || null;
      }

      let neo4jConnected = false;
      if (graphRepo && typeof graphRepo.checkHealth === 'function') {
        try {
          neo4jConnected = await graphRepo.checkHealth();
        } catch (_err) {
          neo4jConnected = false;
        }
      }

      res.json({
        demoOnly: true,
        runtime: metrics.snapshot(),
        database: {
          storageType: profileRepo.storageType || 'memory',
          connected: Boolean(pool),
          pingMs: dbPingMs,
          storageBytes: dbStorageBytes,
          tableCounts,
          aggregationFreshness
        },
        graphEngine: {
          engine: graphRepo?.engine || 'none',
          connected: neo4jConnected
        },
        outbox,
        contextCache: cache
      });
    })
  );

  // Controlled Failure Injection Lab on isolated synthetic data (never mutates live user balances)
  router.post(
    '/system/failure-lab',
    guardAuth,
    guardPerm(PERMISSIONS.CONSOLE_ACCESS),
    asyncHandler(async (req, res) => {
      const scenario = String(req.body?.scenario || 'insufficient_funds');
      const startedAt = performance.now();

      if (scenario === 'insufficient_funds') {
        const assessment = assessPayment({
          profile: { profileId: 'lab_isolated', identity: { persona: 'student', ageGroup: 'above_18' } },
          financialSnapshot: { balancePaise: 50_000, transactions: [], modules: {} },
          merchant: { name: 'Lab Merchant', upiId: 'lab@mock', category: 'General' },
          amountPaise: 250_000
        });
        if (!assessment.allowedToProceed) metrics.recordRejection('insufficientFunds');
        return res.json({
          demoOnly: true,
          scenario,
          passedInvariant: assessment.allowedToProceed === false,
          balanceBeforePaise: 50_000,
          balanceAfterPaise: 50_000,
          durationMs: Math.round((performance.now() - startedAt) * 100) / 100,
          detail: assessment.checks.find((c) => c.level === 'blocking')?.message || 'Blocked insufficient funds cleanly.'
        });
      }

      if (scenario === 'duplicate_event') {
        const first = evaluateEventForIngestion(
          { eventId: 'lab_evt_1', profileId: 'professional', eventType: 'quick_action_selected', featureId: 'scan_qr' },
          []
        );
        const second = evaluateEventForIngestion(
          { eventId: 'lab_evt_1', profileId: 'professional', eventType: 'quick_action_selected', featureId: 'scan_qr' },
          [first.event]
        );
        if (second.duplicate) metrics.recordRejection('duplicateEvents');
        return res.json({
          demoOnly: true,
          scenario,
          passedInvariant: first.accepted === true && second.accepted === false && second.duplicate === true,
          durationMs: Math.round((performance.now() - startedAt) * 100) / 100,
          detail: `First accepted=${first.accepted}, Duplicate rejected=${!second.accepted} (${second.reason})`
        });
      }

      if (scenario === 'outbox_recovery') {
        const result = await processOutboxBatch(profileRepo.pool || null, { batchSize: 50 });
        return res.json({
          demoOnly: true,
          scenario,
          passedInvariant: result.remaining >= 0,
          durationMs: Math.round((performance.now() - startedAt) * 100) / 100,
          detail: `Processed ${result.processed} pending outbox rows, ${result.remaining} remaining.`
        });
      }

      throw new HttpError(400, `Unsupported failure-lab scenario: ${scenario}`);
    })
  );

  // Phase 2 Key Management & Data Classification Status (Never returns raw key material)
  router.get(
    '/system/keys/status',
    guardAuth,
    guardPerm(PERMISSIONS.CONSOLE_ACCESS),
    asyncHandler(async (_req, res) => {
      const inventory = keyManager ? await keyManager.getKeyInventory() : { kmsProvider: 'none', keys: [] };
      res.json({
        demoOnly: true,
        ...inventory,
        classificationSummary: {
          totalFields: DATA_CLASSIFICATION_REGISTRY.length,
          restrictedFields: DATA_CLASSIFICATION_REGISTRY.filter((d) => d.encryptionRequired).map((d) => d.field)
        }
      });
    })
  );

  router.post(
    '/system/keys/rotate',
    guardAuth,
    guardPerm(PERMISSIONS.CONSOLE_ACCESS),
    asyncHandler(async (req, res) => {
      if (!keyManager) throw new HttpError(501, 'KeyManager unavailable');
      const mode = String(req.body?.mode || 'dek');
      if (mode === 'kek') {
        const newKekVersion = String(req.body?.newKekVersion || `kek-v${Date.now()}`);
        const result = await keyManager.rewrapDeksForKekRotation(newKekVersion);
        return res.json({ demoOnly: true, mode: 'kek', ...result });
      }
      const workspaceId = String(req.body?.workspaceId || 'velraj');
      const profileId = String(req.body?.profileId || workspaceId);
      const result = await rotateAndReencryptWorkspace({
        pool: profileRepo.pool || null,
        keyManager,
        workspaceId,
        profileId,
        batchSize: 50
      });
      return res.json({ demoOnly: true, mode: 'dek', ...result });
    })
  );

  return router;
}
