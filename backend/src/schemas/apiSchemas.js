import { z } from 'zod';
import { ALLOWED_EVENT_TYPES } from '../domain/behaviourTracker.js';

export const profileParamsSchema = z.object({
  profileId: z.string().min(1).max(64).regex(/^[a-zA-Z0-9_-]+$/)
});

export const txnParamsSchema = z.object({
  profileId: z.string().min(1).max(64).regex(/^[a-zA-Z0-9_-]+$/),
  txnId: z.string().min(1).max(100)
});

export const updateProfileSettingsSchema = z.object({
  displayName: z.string().min(1).max(80).optional(),
  ageGroup: z.enum(['below_18', 'above_18']).optional(),
  controlMode: z.enum(['parental_controlled', 'own_controlled']).optional(),
  occupation: z.string().max(80).optional(),
  responsibilities: z.array(z.string().max(80)).max(12).optional(),
  approvalThreshold: z.number().int().min(100).max(50000).optional(),
  familyMembers: z
    .array(
      z.object({
        id: z.string().min(1).max(64),
        name: z.string().min(1).max(60),
        relationship: z.enum(['spouse', 'child', 'parent', 'sibling', 'dependent']),
        ageGroup: z.enum(['below_18', 'above_18']),
        monthlyAllowance: z.number().min(0).max(100000).default(0)
      })
    )
    .max(20)
    .optional(),
  goals: z
    .array(
      z.object({
        key: z.string().min(1).max(64),
        title: z.string().min(1).max(120),
        targetAmount: z.number().min(0).max(10_000_000).optional(),
        priority: z.enum(['high', 'medium', 'low']).default('medium')
      })
    )
    .max(12)
    .optional(),
  priorities: z.array(z.string().min(1).max(64)).max(20).optional(),
  pinnedFeatures: z.array(z.string().min(1).max(64)).max(20).optional(),
  enabledSpaces: z
    .object({
      personal: z.boolean().optional(),
      family: z.boolean().optional(),
      business: z.boolean().optional(),
      investments: z.boolean().optional()
    })
    .optional()
});

export const updatePreferencesSchema = z.object({
  pinnedFeatures: z.array(z.string().min(1).max(64)).max(20).optional(),
  dismissedFeatures: z.array(z.string().min(1).max(64)).max(20).optional(),
  priorities: z.array(z.string().min(1).max(64)).max(20).optional(),
  goals: z
    .array(
      z.object({
        key: z.string().min(1).max(64),
        title: z.string().min(1).max(120),
        priority: z.enum(['high', 'medium', 'low']).default('medium')
      })
    )
    .max(12)
    .optional()
});

export const ingestEventSchema = z.object({
  eventId: z.string().min(3).max(100),
  profileId: z.string().min(1).max(64).regex(/^[a-zA-Z0-9_-]+$/),
  eventType: z.string().refine((val) => ALLOWED_EVENT_TYPES.has(val), {
    message: 'Unsupported eventType'
  }),
  featureId: z.string().min(1).max(64).nullable().optional(),
  timestamp: z.string().optional(),
  metadata: z.record(z.unknown()).optional()
});

export const demoSnapshotSchema = z.object({
  balancePaise: z.number().int().min(0).max(100_000_000).optional(),
  transactions: z
    .array(
      z.object({
        txnId: z.string().min(1).max(100),
        amountPaise: z.number().int().min(0).optional(),
        amount: z.number().min(0).optional(),
        type: z.enum(['debit', 'credit', 'internal_transfer']).default('debit'),
        status: z
          .enum([
            'completed',
            'initiated',
            'processing',
            'pending',
            'successful',
            'failed',
            'cancelled',
            'reversed',
            'refunded'
          ])
          .default('successful'),
        category: z.string().max(64).optional(),
        subcategory: z.string().max(64).nullable().optional(),
        entityId: z.enum(['personal', 'business', 'internal_transfer']).optional(),
        entityType: z.enum(['personal', 'business', 'internal_transfer']).optional(),
        paymentSource: z.enum(['finos', 'google_pay', 'phonepe', 'paytm', 'other']).optional(),
        bankAccountId: z.string().max(64).optional(),
        bankAccountLabel: z.string().max(120).optional(),
        note: z.string().max(200).optional(),
        timestamp: z.string().optional(),
        utr: z.string().max(64).optional(),
        paymentMethod: z.string().max(40).optional(),
        idempotencyKey: z.string().max(100).nullable().optional(),
        originalTxnId: z.string().max(100).nullable().optional(),
        refundedByTxnId: z.string().max(100).nullable().optional(),
        merchant: z
          .object({
            id: z.string().max(64).optional(),
            name: z.string().max(120).optional(),
            upiId: z.string().max(120).optional(),
            category: z.string().max(64).optional()
          })
          .optional()
      })
    )
    .max(100)
    .optional(),
  modules: z.record(z.unknown()).optional()
});

export const dashboardResponseSchema = z.object({
  demoOnly: z.literal(true),
  configVersion: z.string(),
  profileId: z.string(),
  persona: z.string(),
  evaluatedAt: z.string(),
  rankedQuickActionIds: z.array(z.string()),
  rankedModuleIds: z.array(z.string()),
  insights: z.array(
    z.object({
      id: z.string(),
      type: z.string(),
      severity: z.enum(['info', 'warning', 'positive']),
      title: z.string(),
      message: z.string(),
      metric: z.string(),
      supportingData: z.record(z.unknown()),
      associatedFeatureId: z.string(),
      generatedAt: z.string()
    })
  ),
  relevanceScores: z.record(z.number()),
  rankingExplanations: z.record(
    z.object({
      score: z.number(),
      baseScore: z.number(),
      components: z.object({
        personaRelevance: z.number(),
        behaviour: z.number(),
        urgency: z.number(),
        goalRelevance: z.number()
      }),
      weights: z.object({
        personaRelevance: z.number(),
        behaviour: z.number(),
        urgency: z.number(),
        goalRelevance: z.number()
      }),
      reason: z.string(),
      isPinned: z.boolean(),
      isDismissed: z.boolean(),
      mandatory: z.boolean()
    })
  ),
  mandatoryFeatures: z.array(z.string()),
  pinnedFeatures: z.array(z.string())
});

export const assessPaymentSchema = z.object({
  profileId: z.string().min(1).max(64),
  amountPaise: z.number().int(),
  merchant: z
    .object({
      id: z.string().max(64).optional(),
      name: z.string().min(1).max(120),
      upiId: z.string().min(1).max(120),
      category: z.string().max(64).optional()
    })
    .default({ name: 'Demo Merchant', upiId: 'demo@mock', category: 'General' }),
  note: z.string().max(120).optional(),
  approvalId: z.string().max(100).nullable().optional(),
  paymentIntentId: z.string().max(100).nullable().optional()
});

export const forecastScenarioSchema = z.object({
  type: z.enum([
    'new_purchase',
    'delay_expense',
    'collect_invoice',
    'change_recurring',
    'increase_savings'
  ]),
  amount: z.number().min(0).max(10_000_000).optional(),
  dayOffset: z.number().int().min(0).max(90).optional(),
  delayDays: z.number().int().min(1).max(60).optional(),
  invoiceId: z.string().max(64).optional(),
  deltaMonthlyAmount: z.number().min(-500_000).max(500_000).optional(),
  monthlyAmount: z.number().min(0).max(500_000).optional(),
  label: z.string().max(80).optional()
});

export const createApprovalSchema = z.object({
  teenProfileId: z.string().min(1).max(64).default('teenager'),
  parentProfileId: z.string().min(1).max(64).default('parent'),
  paymentIntentId: z.string().min(3).max(100),
  merchant: z.object({
    id: z.string().max(64).optional(),
    name: z.string().min(1).max(120),
    upiId: z.string().min(1).max(120),
    category: z.string().max(64).optional()
  }),
  amountPaise: z.number().int().positive().max(10_000_000),
  note: z.string().max(120).optional()
});

export const resolveApprovalSchema = z.object({
  actorProfileId: z.string().min(1).max(64).default('parent'),
  decision: z.enum(['approved', 'declined']),
  resolutionNote: z.string().max(120).optional()
});

export const completeApprovalSchema = z.object({
  merchantUpiId: z.string().min(1).max(120),
  amountPaise: z.number().int().positive(),
  paymentIntentId: z.string().min(3).max(100),
  txnId: z.string().max(100).optional()
});

export const categorizeTransactionSchema = z.object({
  profileId: z.string().min(1).max(64),
  merchant: z
    .object({
      name: z.string().max(120).optional(),
      upiId: z.string().max(120).optional(),
      category: z.string().max(64).optional()
    })
    .default({}),
  note: z.string().max(120).optional(),
  amountPaise: z.number().int().min(0).default(0),
  existingCategory: z.string().max(64).nullable().optional(),
  txnType: z.enum(['debit', 'credit', 'internal_transfer']).optional()
});

export const learnCategoryRuleSchema = z.object({
  profileId: z.string().min(1).max(64),
  txnId: z.string().max(100).optional(),
  merchantKey: z.string().min(1).max(120),
  category: z.string().min(1).max(64),
  entityType: z.enum(['personal', 'business', 'internal_transfer']),
  merchantName: z.string().max(120).optional(),
  note: z.string().max(200).optional(),
  amountPaise: z.number().int().min(0).optional()
});

export const assistantQuerySchema = z.object({
  profileId: z.string().min(1).max(64),
  question: z.string().min(1).max(400)
});

export const transactionFilterQuerySchema = z.object({
  q: z.string().max(120).optional(),
  status: z.string().max(32).optional(),
  type: z.string().max(32).optional(),
  category: z.string().max(64).optional(),
  bankAccountId: z.string().max(64).optional(),
  paymentSource: z.string().max(32).optional(),
  dateFrom: z.string().max(20).optional(),
  dateTo: z.string().max(20).optional(),
  minAmount: z.string().max(20).optional(),
  maxAmount: z.string().max(20).optional(),
  sortBy: z.enum(['newest', 'oldest', 'amount_desc', 'amount_asc']).optional(),
  page: z.coerce.number().int().min(1).optional(),
  limit: z.coerce.number().int().min(1).max(200).optional()
});

export const createTransactionSchema = z.object({
  txnId: z.string().max(100).optional(),
  type: z.enum(['debit', 'credit', 'internal_transfer']).default('debit'),
  amountPaise: z.number().int().positive().max(10_000_000),
  paymentSource: z.enum(['finos', 'google_pay', 'phonepe', 'paytm', 'other']).default('finos'),
  bankAccountId: z.string().max(64).optional(),
  category: z.string().max(64).default('General'),
  subcategory: z.string().max(64).nullable().optional(),
  entityId: z.enum(['personal', 'business', 'internal_transfer']).optional(),
  note: z.string().max(200).default(''),
  status: z
    .enum(['initiated', 'processing', 'pending', 'successful', 'failed', 'cancelled'])
    .default('successful'),
  paymentMethod: z.string().max(40).default('UPI'),
  idempotencyKey: z.string().max(100).nullable().optional(),
  merchant: z.object({
    id: z.string().max(64).optional(),
    name: z.string().min(1).max(120),
    upiId: z.string().min(1).max(120),
    category: z.string().max(64).optional()
  })
});

export const updateTransactionPatchSchema = z
  .object({
    note: z.string().max(200).optional(),
    category: z.string().min(1).max(64).optional(),
    subcategory: z.string().max(64).nullable().optional(),
    entityId: z.enum(['personal', 'business', 'internal_transfer']).optional()
  })
  .refine((v) => Object.keys(v).length > 0, {
    message: 'At least one editable field (note, category, subcategory, entityId) is required'
  });

export const transitionStatusSchema = z.object({
  status: z.enum([
    'initiated',
    'processing',
    'pending',
    'successful',
    'failed',
    'cancelled',
    'reversed',
    'refunded'
  ]),
  reason: z.string().max(160).optional()
});

export const refundTransactionSchema = z.object({
  mode: z.enum(['refund', 'reversal']).default('refund'),
  reason: z.string().max(160).optional()
});

export const onboardUserSchema = z.object({
  profileId: z.string().min(1).max(64).default('professional'),
  name: z.string().min(1).max(80),
  upiId: z.string().min(3).max(80).optional(),
  ageGroup: z.enum(['below_18', 'above_18']).default('above_18'),
  occupation: z.string().max(80).optional(),
  businessName: z.string().max(80).optional()
});

export const addFamilyGraphSchema = z.object({
  name: z.string().min(1).max(60),
  relationship: z.enum(['spouse', 'child', 'parent', 'sibling', 'dependent']),
  ageGroup: z.enum(['below_18', 'above_18']).default('above_18'),
  upiId: z.string().max(80).optional(),
  monthlyAllowance: z.number().min(0).max(100000).default(0)
});

export const addBusinessPartySchema = z.object({
  role: z.enum(['supplier', 'customer']),
  name: z.string().min(1).max(80),
  upiId: z.string().min(3).max(80),
  category: z.string().max(60).optional(),
  amount: z.number().min(0).max(10_000_000).default(0),
  dueInDays: z.number().int().min(0).max(365).default(5)
});
