// Centralized FinOS Feature Registry (Pure Domain Logic — Zero UI/Express Imports)
// Reuses exact quickAction IDs and module IDs from src/config/personaEngine.js.

export const FEATURE_REGISTRY = [
  {
    id: 'scan_pay',
    quickActionId: 'scan_pay',
    moduleId: null,
    kind: 'payment_control',
    label: 'Scan & Pay',
    description: 'Primary simulated UPI QR & merchant payment flow',
    supportedPersonas: ['teenager', 'student', 'professional', 'parent', 'business'],
    mandatory: true,
    requiredPermissions: ['upi:initiate_demo_payment'],
    eligibilityRules: { requiresActiveBalance: false },
    relevantCategories: ['UPI Transfer', 'Snacks', 'Food', 'Travel', 'Groceries'],
    relatedGoals: ['everyday_payments'],
    defaultPriority: 100,
    personaAffinity: {
      teenager: 92,
      student: 95,
      professional: 95,
      parent: 95,
      business: 82
    }
  },
  {
    id: 'security_controls',
    quickActionId: null,
    moduleId: null,
    kind: 'security_control',
    label: 'Security & Payment Controls',
    description: 'Consistent demo PIN info, transaction limits, audio, and reset controls',
    supportedPersonas: ['teenager', 'student', 'professional', 'parent', 'business'],
    mandatory: true,
    requiredPermissions: ['security:view_controls'],
    eligibilityRules: {},
    relevantCategories: [],
    relatedGoals: [],
    defaultPriority: 99,
    personaAffinity: {
      teenager: 90,
      student: 90,
      professional: 90,
      parent: 90,
      business: 90
    }
  },
  // Teenager features
  {
    id: 'spending_limit',
    quickActionId: 'spending_limits',
    moduleId: 'spending_limit',
    moduleType: 'spending_limit',
    kind: 'module',
    label: 'Weekly Spending Limit',
    description: 'Weekly spending guardrail managed with Parent',
    supportedPersonas: ['teenager'],
    mandatory: false,
    requiredPermissions: ['teen:view_limits'],
    eligibilityRules: { requiresModuleData: 'spendingLimit' },
    relevantCategories: ['Snacks', 'Books', 'Gaming', 'Entertainment'],
    relatedGoals: ['stay_within_allowance'],
    defaultPriority: 85,
    personaAffinity: { teenager: 88 }
  },
  {
    id: 'savings_goals',
    quickActionId: 'savings_goals',
    moduleId: 'savings_goals',
    moduleType: 'savings_goals',
    kind: 'module',
    label: 'Savings Goals',
    description: 'Allocate allowance into personal savings targets',
    supportedPersonas: ['teenager'],
    mandatory: false,
    requiredPermissions: ['teen:manage_goals'],
    eligibilityRules: { requiresModuleData: 'savingsGoals' },
    relevantCategories: ['Savings Goal', 'Allowance'],
    relatedGoals: ['headset', 'sketchbook', 'savings'],
    defaultPriority: 82,
    personaAffinity: { teenager: 86 }
  },
  {
    id: 'parental_approvals',
    quickActionId: 'parent_approvals',
    moduleId: 'parental_approvals',
    moduleType: 'parental_approvals',
    kind: 'module',
    label: 'Parental Approvals',
    description: 'Approval status for purchases above guardrail threshold',
    supportedPersonas: ['teenager'],
    mandatory: false,
    requiredPermissions: ['teen:request_approval'],
    eligibilityRules: { minAgeGroup: 'teen' },
    relevantCategories: ['Approved Purchase', 'Books', 'Gaming'],
    relatedGoals: ['guided_spending'],
    defaultPriority: 78,
    personaAffinity: { teenager: 82 }
  },
  // Student features
  {
    id: 'split_bills',
    quickActionId: 'split_bills',
    moduleId: 'split_bills',
    moduleType: 'split_bills',
    kind: 'module',
    label: 'Split Bills',
    description: 'Settle shared hostel, dining, and cab expenses with friends',
    supportedPersonas: ['student'],
    mandatory: false,
    requiredPermissions: ['student:settle_split'],
    eligibilityRules: { requiresModuleData: 'splits' },
    relevantCategories: ['Bill Split Settlement', 'Bill Split', 'Social', 'Food'],
    relatedGoals: ['social_budget', 'hostel_living'],
    defaultPriority: 84,
    personaAffinity: { student: 84 }
  },
  {
    id: 'food_budget',
    quickActionId: 'food_budget',
    moduleId: 'food_budget',
    moduleType: 'budget_tracker',
    kind: 'module',
    label: 'Food Budget',
    description: 'Track cafeteria, mess, and dining spending against monthly cap',
    supportedPersonas: ['student'],
    mandatory: false,
    requiredPermissions: ['student:view_budget'],
    eligibilityRules: { requiresModuleData: 'foodBudget' },
    relevantCategories: ['Food', 'Cafeteria', 'Canteen', 'Dining', 'Catering'],
    relatedGoals: ['food_savings', 'hostel_living'],
    defaultPriority: 82,
    personaAffinity: { student: 82 }
  },
  {
    id: 'travel_pass',
    quickActionId: 'travel_pocket',
    moduleId: 'travel_pass',
    moduleType: 'travel_pass',
    kind: 'module',
    label: 'Travel & Pass',
    description: 'Metro smart card, fuel, and campus commute budget tracking',
    supportedPersonas: ['student'],
    mandatory: false,
    requiredPermissions: ['student:topup_travel'],
    eligibilityRules: { requiresModuleData: 'travelPass' },
    relevantCategories: ['Travel', 'Campus Travel', 'Transport', 'Fuel', 'Metro'],
    relatedGoals: ['commute_efficiency', 'travel_savings'],
    defaultPriority: 76,
    personaAffinity: { student: 78 }
  },
  // Working Professional features
  {
    id: 'salary_cashflow',
    quickActionId: 'rent_cards',
    moduleId: 'salary_cashflow',
    moduleType: 'salary_cashflow',
    kind: 'module',
    label: 'Rent & Bills',
    description: 'Monthly salary allocation and one-tap rent transfer',
    supportedPersonas: ['professional'],
    mandatory: false,
    requiredPermissions: ['pro:pay_rent'],
    eligibilityRules: { requiresModuleData: 'salaryCashflow' },
    relevantCategories: ['Monthly Rent', 'Salary', 'Rent'],
    relatedGoals: ['cashflow_balance', 'rent_on_time'],
    defaultPriority: 84,
    personaAffinity: { professional: 85 }
  },
  {
    id: 'investments',
    quickActionId: 'investments',
    moduleId: 'investments',
    moduleType: 'investments',
    kind: 'module',
    label: 'Investments',
    description: 'SIP portfolio overview and instant top-ups',
    supportedPersonas: ['professional'],
    mandatory: false,
    requiredPermissions: ['pro:manage_investments'],
    eligibilityRules: { requiresModuleData: 'investments' },
    relevantCategories: ['Investment', 'SIP Investment'],
    relatedGoals: ['wealth_growth', 'retirement_sip'],
    defaultPriority: 82,
    personaAffinity: { professional: 84 }
  },
  {
    id: 'emis_subscriptions',
    quickActionId: 'upcoming_emis',
    moduleId: 'emis_subscriptions',
    moduleType: 'emis_subscriptions',
    kind: 'module',
    label: 'Upcoming EMIs',
    description: 'Upcoming EMI schedules and recurring subscriptions',
    supportedPersonas: ['professional'],
    mandatory: false,
    requiredPermissions: ['pro:pay_emi'],
    eligibilityRules: { requiresModuleData: 'emisSubscriptions' },
    relevantCategories: ['EMI Repayment', 'Subscription'],
    relatedGoals: ['debt_free', 'credit_health'],
    defaultPriority: 80,
    personaAffinity: { professional: 82 }
  },
  // Parent features
  {
    id: 'child_approvals',
    quickActionId: 'approvals',
    moduleId: 'child_approvals',
    moduleType: 'child_approvals',
    kind: 'module',
    label: 'Approvals',
    description: 'Review and approve or decline child purchase requests',
    supportedPersonas: ['parent'],
    mandatory: false,
    requiredPermissions: ['parent:resolve_approvals'],
    eligibilityRules: { requiresModuleData: 'childApprovals' },
    relevantCategories: ['Approved Purchase'],
    relatedGoals: ['child_guidance'],
    defaultPriority: 86,
    personaAffinity: { parent: 88 }
  },
  {
    id: 'household_bills',
    quickActionId: 'household_bills',
    moduleId: 'household_bills',
    moduleType: 'household_bills',
    kind: 'module',
    label: 'Household Bills',
    description: 'Electricity, broadband, and recurring utility bills',
    supportedPersonas: ['parent'],
    mandatory: false,
    requiredPermissions: ['parent:pay_bills'],
    eligibilityRules: { requiresModuleData: 'householdBills' },
    relevantCategories: ['Household Utility', 'Utilities', 'Groceries'],
    relatedGoals: ['household_stability'],
    defaultPriority: 83,
    personaAffinity: { parent: 85 }
  },
  {
    id: 'family_budget',
    quickActionId: 'allowances',
    moduleId: 'family_budget',
    moduleType: 'family_budget',
    kind: 'module',
    label: 'Allowances',
    description: 'Monthly household buckets and child allowance transfers',
    supportedPersonas: ['parent'],
    mandatory: false,
    requiredPermissions: ['parent:send_allowance'],
    eligibilityRules: { requiresModuleData: 'familyBudget' },
    relevantCategories: ['Allowance', 'Child Allowance', 'Groceries'],
    relatedGoals: ['family_savings'],
    defaultPriority: 79,
    personaAffinity: { parent: 81 }
  },
  // Business Owner features
  {
    id: 'receive_money',
    quickActionId: 'receive_money',
    moduleId: null,
    kind: 'payment_control',
    label: 'Receive Money',
    description: 'Display merchant QR code to accept incoming UPI payments',
    supportedPersonas: ['business'],
    mandatory: false,
    requiredPermissions: ['business:collect_qr'],
    eligibilityRules: {},
    relevantCategories: ['Sales', 'QR Collection'],
    relatedGoals: ['working_capital'],
    defaultPriority: 88,
    personaAffinity: { business: 92 }
  },
  {
    id: 'cash_flow_prediction',
    quickActionId: 'cash_flow',
    moduleId: 'cash_flow_prediction',
    moduleType: 'cash_flow_prediction',
    kind: 'module',
    label: 'Cash Flow',
    description: '14-day inflow vs outflow projection and dip alerts',
    supportedPersonas: ['business'],
    mandatory: false,
    requiredPermissions: ['business:view_cashflow'],
    eligibilityRules: { requiresModuleData: 'cashFlow' },
    relevantCategories: ['Sales', 'Inventory', 'Inventory Expense'],
    relatedGoals: ['working_capital', 'liquidity_buffer'],
    defaultPriority: 86,
    personaAffinity: { business: 90 }
  },
  {
    id: 'invoices_pending',
    quickActionId: 'invoices',
    moduleId: 'invoices_pending',
    moduleType: 'invoices_pending',
    kind: 'module',
    label: 'Invoices',
    description: 'Pending and overdue client receivables',
    supportedPersonas: ['business'],
    mandatory: false,
    requiredPermissions: ['business:collect_invoices'],
    eligibilityRules: { requiresModuleData: 'invoices' },
    relevantCategories: ['Invoice Collection', 'Sales'],
    relatedGoals: ['receivables_recovery', 'working_capital'],
    defaultPriority: 84,
    personaAffinity: { business: 87 }
  },
  {
    id: 'inventory_expenses',
    quickActionId: null,
    moduleId: 'inventory_expenses',
    moduleType: 'inventory_expenses',
    kind: 'module',
    label: 'Inventory & Suppliers',
    description: 'Supplier restock expenses and logistics settlements',
    supportedPersonas: ['business'],
    mandatory: false,
    requiredPermissions: ['business:pay_suppliers'],
    eligibilityRules: { requiresModuleData: 'inventoryExpenses' },
    relevantCategories: ['Inventory', 'Inventory Expense'],
    relatedGoals: ['supply_continuity'],
    defaultPriority: 78,
    personaAffinity: { business: 80 }
  }
];

export function getFeatureById(featureId) {
  return FEATURE_REGISTRY.find((f) => f.id === featureId) || null;
}

/**
 * Separates feature visibility (eligibility) from authorization (permissions).
 * A high relevance score never grants restricted permissions.
 */
export function isFeatureAuthorized(feature, profile) {
  const granted = new Set(profile?.permissions || []);
  return feature.requiredPermissions.every((perm) => granted.has(perm));
}

export function isFeatureEligible(feature, profile, financialSnapshot) {
  const persona = profile?.identity?.persona;
  if (!feature.supportedPersonas.includes(persona)) {
    return { eligible: false, reason: `Unsupported for persona ${persona}` };
  }

  if (!isFeatureAuthorized(feature, profile)) {
    return { eligible: false, reason: 'Missing required permission' };
  }

  const rules = feature.eligibilityRules || {};
  if (rules.requiresModuleData && !financialSnapshot?.modules?.[rules.requiresModuleData]) {
    return { eligible: false, reason: `Missing required financial data (${rules.requiresModuleData})` };
  }

  return { eligible: true, reason: 'Eligible and authorized' };
}
