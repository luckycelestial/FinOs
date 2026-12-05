// Replaceable In-Memory Demo Data Repository
// Seeded with Teenager, Student A (Hostel), Student B (Day Scholar), Professional, Parent, Business.

import { ProfileRepository } from './profileRepository.js';
import { EventRepository } from './eventRepository.js';
import { toPaise } from '../domain/money.js';
import { createApprovalRecord, normalizeApprovalExpiry } from '../domain/approvalService.js';
import {
  normalizeTransaction,
  buildWeeklyCategoryView
} from '../domain/transactionService.js';
import {
  buildCategoryDecisionRecord,
  resolveLatestDecisionsByTxn
} from '../domain/categorizationEngine.js';
import {
  applyPaymentTransition,
  deriveBalanceAndViews
} from '../reliability/paymentStateMachine.js';

function clone(obj) {
  return JSON.parse(JSON.stringify(obj));
}

function buildSeedProfiles() {
  const nowIso = new Date().toISOString();

  return {
    teenager: {
      profileId: 'teenager',
      displayName: 'Aarav (Teenager)',
      subtitle: 'Weekly allowance & guided goals',
      identity: {
        persona: 'teenager',
        roles: ['teenager', 'dependent'],
        ageGroup: 'below_18',
        controlMode: 'parental_controlled',
        guardianProfileId: 'parent',
        occupation: 'High School Student',
        responsibilities: ['Stay within weekly allowance', 'Save for personal goals']
      },
      familyMembers: [
        { id: 'fam_guardian_meera', name: 'Meera', relationship: 'parent', ageGroup: 'above_18', monthlyAllowance: 0 }
      ],
      permissions: [
        'upi:initiate_demo_payment',
        'security:view_controls',
        'teen:view_limits',
        'teen:manage_goals',
        'teen:request_approval'
      ],
      intent: {
        goals: [
          { key: 'headset', title: 'Gaming Headset', priority: 'high' },
          { key: 'sketchbook', title: 'Art & Sketch Kit', priority: 'medium' }
        ],
        priorities: ['savings_goals', 'stay_within_allowance'],
        pinnedFeatures: [],
        dismissedFeatures: []
      },
      financialSnapshot: {
        balancePaise: toPaise(1450),
        updatedAt: nowIso,
        transactions: [
          {
            txnId: 'TXN-MOCK-TEEN-884120',
            amountPaise: toPaise(180),
            type: 'debit',
            status: 'successful',
            paymentSource: 'finos',
            category: 'Snacks',
            entityId: 'personal',
            note: 'After-school cold coffee & sandwich',
            timestamp: new Date(Date.now() - 2 * 3_600_000).toISOString(),
            merchant: { name: 'Campus Snack Shack', upiId: 'snackshack@mock' }
          },
          {
            txnId: 'TXN-MOCK-TEEN-742910',
            amountPaise: toPaise(240),
            type: 'debit',
            status: 'successful',
            paymentSource: 'google_pay',
            category: 'Books',
            entityId: 'personal',
            note: 'Sketching markers',
            timestamp: new Date(Date.now() - 26 * 3_600_000).toISOString(),
            merchant: { name: 'Manga & Comics Corner', upiId: 'comiccorner@mockupi' }
          },
          {
            txnId: 'TXN-MOCK-TEEN-610294',
            amountPaise: toPaise(1000),
            type: 'credit',
            status: 'successful',
            paymentSource: 'finos',
            category: 'Allowance',
            entityId: 'personal',
            note: 'Weekly allowance from Parent',
            timestamp: new Date(Date.now() - 72 * 3_600_000).toISOString(),
            merchant: { name: 'Weekly Allowance (Parent)', upiId: 'parent.meera@mockbank' }
          }
        ].map((t) => normalizeTransaction(t, { profileId: 'teenager' })),
        modules: {
          spendingLimit: { limit: 1000, spent: 420, approvalThreshold: 500 },
          savingsGoals: [
            { id: 'headset', title: 'Gaming Headset', saved: 1850, target: 2500 },
            { id: 'sketchbook', title: 'Art & Sketch Kit', saved: 450, target: 600 }
          ],
          parentalApprovals: [
            { id: 'req_art', item: 'Art Supplies Bundle', merchant: 'Campus Hobby Store', amount: 650, status: 'pending' },
            { id: 'req_pass', item: 'Weekend Coding Workshop', merchant: 'TechClub Mock', amount: 550, status: 'approved' }
          ]
        }
      }
    },

    student_hostel: {
      profileId: 'student_hostel',
      displayName: 'Student A — Hostel Student',
      subtitle: 'Frequent cafeteria spends & group bill splits',
      identity: {
        persona: 'student',
        roles: ['student', 'hostel_resident'],
        ageGroup: 'above_18',
        controlMode: 'own_controlled',
        occupation: 'Undergraduate (On-Campus Hostel)',
        responsibilities: ['Monthly food budget', 'Shared hostel bills']
      },
      familyMembers: [],
      permissions: [
        'upi:initiate_demo_payment',
        'security:view_controls',
        'student:settle_split',
        'student:view_budget',
        'student:topup_travel'
      ],
      intent: {
        goals: [
          { key: 'food_savings', title: 'Keep monthly food spend under ₹2,000', priority: 'high' },
          { key: 'social_budget', title: 'Settle hostel splits on time', priority: 'high' }
        ],
        priorities: ['food_budget', 'split_bills'],
        pinnedFeatures: [],
        dismissedFeatures: []
      },
      financialSnapshot: {
        balancePaise: toPaise(2450),
        updatedAt: nowIso,
        transactions: [
          {
            txnId: 'TXN-MOCK-STU-A1',
            amountPaise: toPaise(250),
            type: 'debit',
            status: 'successful',
            paymentSource: 'google_pay',
            bankAccountId: 'bank_state_4321',
            bankAccountLabel: 'State Mock Bank •••• 4321',
            category: 'Food',
            entityId: 'personal',
            note: 'Canteen lunch combo',
            timestamp: new Date(Date.now() - 2 * 3_600_000).toISOString(),
            merchant: { name: 'Campus Cafeteria Mock', upiId: 'cafeteria@mockupi' }
          },
          {
            txnId: 'TXN-MOCK-STU-A-PEND',
            amountPaise: toPaise(299),
            type: 'debit',
            status: 'pending',
            paymentSource: 'phonepe',
            bankAccountId: 'bank_state_4321',
            bankAccountLabel: 'State Mock Bank •••• 4321',
            category: 'Subscription',
            entityId: 'personal',
            note: 'Hostel Wi-Fi monthly plan (awaiting settlement)',
            timestamp: new Date(Date.now() - 4 * 3_600_000).toISOString(),
            merchant: { name: 'Campus Fiber Wi-Fi', upiId: 'campuswifi@mock' }
          },
          {
            txnId: 'TXN-MOCK-STU-A2',
            amountPaise: toPaise(180),
            type: 'debit',
            status: 'successful',
            paymentSource: 'paytm',
            bankAccountId: 'bank_state_4321',
            bankAccountLabel: 'State Mock Bank •••• 4321',
            category: 'Cafeteria',
            entityId: 'personal',
            note: 'Evening coffee & snacks',
            timestamp: new Date(Date.now() - 20 * 3_600_000).toISOString(),
            merchant: { name: 'Campus Cafeteria Mock', upiId: 'cafeteria@mockupi' }
          },
          {
            txnId: 'TXN-MOCK-STU-A-FAIL',
            amountPaise: toPaise(140),
            type: 'debit',
            status: 'failed',
            paymentSource: 'paytm',
            bankAccountId: 'bank_state_4321',
            bankAccountLabel: 'State Mock Bank •••• 4321',
            category: 'Food',
            entityId: 'personal',
            note: 'Gateway timeout during peak hour',
            timestamp: new Date(Date.now() - 28 * 3_600_000).toISOString(),
            merchant: { name: 'Cafeteria Express Counter', upiId: 'cafexpress@mock' }
          },
          {
            txnId: 'TXN-MOCK-STU-A3',
            amountPaise: toPaise(320),
            type: 'debit',
            status: 'successful',
            paymentSource: 'finos',
            bankAccountId: 'bank_state_4321',
            bankAccountLabel: 'State Mock Bank •••• 4321',
            category: 'Bill Split Settlement',
            entityId: 'personal',
            note: 'Hostel pizza split with Kabir',
            timestamp: new Date(Date.now() - 36 * 3_600_000).toISOString(),
            merchant: { name: 'Hostel Pizza Split', upiId: 'kabir.hostel@mock' }
          },
          {
            txnId: 'TXN-MOCK-STU-A4',
            amountPaise: toPaise(210),
            type: 'debit',
            status: 'successful',
            paymentSource: 'google_pay',
            bankAccountId: 'bank_hdfc_7712',
            bankAccountLabel: 'Campus Savings Mock •••• 7712',
            category: 'Food',
            entityId: 'personal',
            note: 'Club catering snacks',
            timestamp: new Date(Date.now() - 50 * 3_600_000).toISOString(),
            merchant: { name: 'Catering Events Demo', upiId: 'cateringdemo@mock' }
          },
          {
            txnId: 'TXN-MOCK-STU-A5',
            amountPaise: toPaise(190),
            type: 'debit',
            status: 'successful',
            paymentSource: 'phonepe',
            bankAccountId: 'bank_state_4321',
            bankAccountLabel: 'State Mock Bank •••• 4321',
            category: 'Bill Split Settlement',
            entityId: 'personal',
            note: 'Cab split with Sneha',
            timestamp: new Date(Date.now() - 62 * 3_600_000).toISOString(),
            merchant: { name: 'Cab Split', upiId: 'sneha.campus@mock' }
          },
          {
            txnId: 'TXN-MOCK-STU-A-REF-CR',
            amountPaise: toPaise(350),
            type: 'credit',
            status: 'successful',
            paymentSource: 'finos',
            bankAccountId: 'bank_state_4321',
            bankAccountLabel: 'State Mock Bank •••• 4321',
            category: 'Books',
            subcategory: 'Refund',
            entityId: 'personal',
            originalTxnId: 'TXN-MOCK-STU-A-REF-ORIG',
            note: 'Refund for cancelled lab manual order',
            timestamp: new Date(Date.now() - 70 * 3_600_000).toISOString(),
            merchant: { name: 'College Bookstore Demo (Refund)', upiId: 'bookstore@mockupi' }
          },
          {
            txnId: 'TXN-MOCK-STU-A-REF-ORIG',
            amountPaise: toPaise(350),
            type: 'debit',
            status: 'refunded',
            refundedByTxnId: 'TXN-MOCK-STU-A-REF-CR',
            paymentSource: 'finos',
            bankAccountId: 'bank_state_4321',
            bankAccountLabel: 'State Mock Bank •••• 4321',
            category: 'Books',
            entityId: 'personal',
            note: 'Lab manual pre-order (refunded)',
            timestamp: new Date(Date.now() - 75 * 3_600_000).toISOString(),
            merchant: { name: 'College Bookstore Demo', upiId: 'bookstore@mockupi' }
          },
          {
            txnId: 'TXN-MOCK-STU-A6',
            amountPaise: toPaise(60),
            type: 'debit',
            status: 'successful',
            paymentSource: 'google_pay',
            bankAccountId: 'bank_state_4321',
            bankAccountLabel: 'State Mock Bank •••• 4321',
            category: 'Travel',
            entityId: 'personal',
            note: 'Metro short hop',
            timestamp: new Date(Date.now() - 84 * 3_600_000).toISOString(),
            merchant: { name: 'City Metro Smart Pass', upiId: 'metrotransit@mock' }
          },
          {
            txnId: 'TXN-MOCK-STU-A-IN',
            amountPaise: toPaise(3000),
            type: 'credit',
            status: 'successful',
            paymentSource: 'finos',
            bankAccountId: 'bank_state_4321',
            bankAccountLabel: 'State Mock Bank •••• 4321',
            category: 'Pocket Money',
            entityId: 'personal',
            note: 'Monthly pocket money allowance',
            timestamp: new Date(Date.now() - 120 * 3_600_000).toISOString(),
            merchant: { name: 'Monthly Pocket Money', upiId: 'familyvault@mockbank' }
          }
        ].map((t) => normalizeTransaction(t, { profileId: 'student_hostel' })),
        modules: {
          foodBudget: { spent: 1650, budget: 2000 },
          splits: [
            { id: 'split_pizza', title: 'Hostel Pizza Night', yourShare: 280, settled: false },
            { id: 'split_cab', title: 'Cab to Railway Station', yourShare: 150, settled: false }
          ],
          travelPass: { metroBalance: 420, travelSpent: 160, monthlyTravelCap: 800 }
        }
      }
    },

    student_dayscholar: {
      profileId: 'student_dayscholar',
      displayName: 'Student B — Day Scholar',
      subtitle: 'Daily metro & fuel commute, low cafeteria spend',
      identity: {
        persona: 'student',
        roles: ['student', 'daily_commuter'],
        ageGroup: 'above_18',
        controlMode: 'own_controlled',
        occupation: 'Undergraduate (Day Scholar)',
        responsibilities: ['Daily metro & fuel commute', 'Semester transport pass']
      },
      familyMembers: [],
      permissions: [
        'upi:initiate_demo_payment',
        'security:view_controls',
        'student:settle_split',
        'student:view_budget',
        'student:topup_travel'
      ],
      intent: {
        goals: [
          { key: 'commute_efficiency', title: 'Monthly Metro & Fuel Commute Goal', priority: 'high' },
          { key: 'travel_savings', title: 'Save ₹400 on monthly transit', priority: 'high' }
        ],
        priorities: ['travel', 'metro', 'commute'],
        pinnedFeatures: [],
        dismissedFeatures: []
      },
      financialSnapshot: {
        balancePaise: toPaise(2850),
        updatedAt: nowIso,
        transactions: [
          { txnId: 'TXN-MOCK-STU-B1', amountPaise: toPaise(450), type: 'debit', status: 'successful', paymentSource: 'google_pay', category: 'Fuel', entityId: 'personal', timestamp: new Date(Date.now() - 3 * 3_600_000).toISOString(), merchant: { name: 'Highway Fuel Station', upiId: 'fuelhub@mock' } },
          { txnId: 'TXN-MOCK-STU-B2', amountPaise: toPaise(300), type: 'debit', status: 'successful', paymentSource: 'phonepe', category: 'Travel', entityId: 'personal', timestamp: new Date(Date.now() - 25 * 3_600_000).toISOString(), merchant: { name: 'City Metro Smart Pass', upiId: 'metrotransit@mock' } },
          { txnId: 'TXN-MOCK-STU-B3', amountPaise: toPaise(220), type: 'debit', status: 'successful', paymentSource: 'paytm', category: 'Metro', entityId: 'personal', timestamp: new Date(Date.now() - 48 * 3_600_000).toISOString(), merchant: { name: 'City Metro Smart Pass', upiId: 'metrotransit@mock' } },
          { txnId: 'TXN-MOCK-STU-B4', amountPaise: toPaise(380), type: 'debit', status: 'successful', paymentSource: 'finos', category: 'Transport', entityId: 'personal', timestamp: new Date(Date.now() - 72 * 3_600_000).toISOString(), merchant: { name: 'Campus Shuttle Pass', upiId: 'shuttle@mock' } },
          { txnId: 'TXN-MOCK-STU-B5', amountPaise: toPaise(95), type: 'debit', status: 'successful', paymentSource: 'google_pay', category: 'Cafeteria', entityId: 'personal', timestamp: new Date(Date.now() - 96 * 3_600_000).toISOString(), merchant: { name: 'Campus Cafeteria Mock', upiId: 'cafeteria@mockupi' } }
        ].map((t) => normalizeTransaction(t, { profileId: 'student_dayscholar' })),
        modules: {
          foodBudget: { spent: 390, budget: 2000 },
          splits: [
            { id: 'split_pizza', title: 'Project Team Snacks', yourShare: 140, settled: true }
          ],
          travelPass: { metroBalance: 110, travelSpent: 1350, monthlyTravelCap: 1500 }
        }
      }
    },

    professional: {
      profileId: 'professional',
      displayName: 'Vikram (Working Pro)',
      subtitle: 'Salary, SIP investments, rent & EMIs',
      identity: {
        persona: 'professional',
        roles: ['salaried_employee', 'investor'],
        ageGroup: 'above_18',
        controlMode: 'own_controlled',
        occupation: 'Software Engineer',
        responsibilities: ['Monthly rent', 'SIP wealth plan', 'EMI repayments']
      },
      familyMembers: [],
      permissions: [
        'upi:initiate_demo_payment',
        'security:view_controls',
        'pro:pay_rent',
        'pro:manage_investments',
        'pro:pay_emi'
      ],
      intent: {
        goals: [
          { key: 'debt_free', title: 'Pay EMIs before due date', priority: 'high' },
          { key: 'wealth_growth', title: 'Grow SIP investments', priority: 'medium' }
        ],
        priorities: ['emis_subscriptions', 'investments'],
        pinnedFeatures: [],
        dismissedFeatures: []
      },
      financialSnapshot: {
        balancePaise: toPaise(42800),
        updatedAt: nowIso,
        transactions: [
          { txnId: 'TXN-MOCK-PRO-512098', amountPaise: toPaise(18000), type: 'internal_transfer', status: 'successful', paymentSource: 'finos', category: 'Investment', entityId: 'internal_transfer', timestamp: new Date(Date.now() - 5 * 3_600_000).toISOString(), merchant: { name: 'Nifty 50 Index SIP', upiId: 'nifty50sip@mock' } },
          { txnId: 'TXN-MOCK-PRO-498211', amountPaise: toPaise(649), type: 'debit', status: 'successful', paymentSource: 'google_pay', category: 'Subscription', entityId: 'personal', timestamp: new Date(Date.now() - 28 * 3_600_000).toISOString(), merchant: { name: 'Cloud Workspace Pro', upiId: 'cloudpro@mock' } },
          { txnId: 'TXN-MOCK-PRO-100293', amountPaise: toPaise(115000), type: 'credit', status: 'successful', paymentSource: 'finos', category: 'Salary', entityId: 'personal', timestamp: new Date(Date.now() - 96 * 3_600_000).toISOString(), merchant: { name: 'TechNova Systems Salary', upiId: 'payroll.technova@mock' } }
        ].map((t) => normalizeTransaction(t, { profileId: 'professional' })),
        modules: {
          salaryCashflow: { monthlySalary: 115000, rentAmount: 24000, rentDueDays: 6 },
          investments: { totalValue: 482500 },
          emisSubscriptions: {
            emis: [{ id: 'emi_laptop', title: 'MacBook Pro EMI (6/12)', amount: 8450, dueInDays: 3 }],
            subscriptionsCount: 3
          }
        }
      }
    },

    parent: {
      profileId: 'parent',
      displayName: 'Meera (Parent)',
      subtitle: 'Household bills, family budget & child approvals',
      identity: {
        persona: 'parent',
        roles: ['parent', 'household_manager'],
        ageGroup: 'above_18',
        controlMode: 'own_controlled',
        occupation: 'Household & Finance Lead',
        responsibilities: ['Utility bills', 'Family budget', 'Child purchase approvals']
      },
      familyMembers: [
        { id: 'fam_aarav', name: 'Aarav', relationship: 'child', ageGroup: 'below_18', monthlyAllowance: 1000 },
        { id: 'fam_riya', name: 'Riya', relationship: 'child', ageGroup: 'below_18', monthlyAllowance: 800 }
      ],
      permissions: [
        'upi:initiate_demo_payment',
        'security:view_controls',
        'parent:resolve_approvals',
        'parent:pay_bills',
        'parent:send_allowance'
      ],
      intent: {
        goals: [
          { key: 'child_guidance', title: 'Review teen purchase requests', priority: 'high' },
          { key: 'household_stability', title: 'Pay monthly utilities on time', priority: 'high' }
        ],
        priorities: ['child_approvals', 'household_bills'],
        pinnedFeatures: [],
        dismissedFeatures: []
      },
      financialSnapshot: {
        balancePaise: toPaise(18500),
        updatedAt: nowIso,
        transactions: [
          { txnId: 'TXN-MOCK-PAR-319822', amountPaise: toPaise(1680), type: 'debit', status: 'successful', paymentSource: 'phonepe', category: 'Groceries', entityId: 'personal', timestamp: new Date(Date.now() - 6 * 3_600_000).toISOString(), merchant: { name: 'FreshBasket Family Mart', upiId: 'freshbasket@mock' } },
          { txnId: 'TXN-MOCK-PAR-298401', amountPaise: toPaise(1000), type: 'debit', status: 'successful', paymentSource: 'finos', category: 'Allowance', entityId: 'personal', timestamp: new Date(Date.now() - 72 * 3_600_000).toISOString(), merchant: { name: 'Aarav Teen Allowance', upiId: 'aarav.teen@mockbank' } }
        ].map((t) => normalizeTransaction(t, { profileId: 'parent' })),
        modules: {
          childApprovals: [
            { id: 'req_art', childName: 'Aarav (Teen)', item: 'Art Supplies Bundle', amount: 650, status: 'pending' },
            { id: 'req_books', childName: 'Riya (School)', item: 'School Book Fair Pass', amount: 400, status: 'pending' }
          ],
          householdBills: [
            { id: 'bill_elec', title: 'Metro Power Electricity', amount: 2450, dueInDays: 2 },
            { id: 'bill_wifi', title: 'Home Fiber Broadband', amount: 999, dueInDays: 5 }
          ],
          familyBudget: { totalBudget: 35000, spent: 16500 }
        }
      }
    },

    business: {
      profileId: 'business',
      displayName: 'Kiran Studio & Retail',
      subtitle: 'Working capital, invoices & cash-flow prediction',
      identity: {
        persona: 'business',
        roles: ['merchant', 'business_owner'],
        ageGroup: 'above_18',
        controlMode: 'own_controlled',
        occupation: 'Retail Store Owner',
        responsibilities: ['Working capital buffer', 'Supplier restocks', 'Client receivables']
      },
      familyMembers: [],
      permissions: [
        'upi:initiate_demo_payment',
        'security:view_controls',
        'business:collect_qr',
        'business:view_cashflow',
        'business:collect_invoices',
        'business:pay_suppliers'
      ],
      intent: {
        goals: [
          { key: 'working_capital', title: 'Maintain healthy weekly cash buffer', priority: 'high' },
          { key: 'receivables_recovery', title: 'Collect overdue invoices', priority: 'high' }
        ],
        priorities: ['cash_flow_prediction', 'invoices_pending'],
        pinnedFeatures: [],
        dismissedFeatures: []
      },
      financialSnapshot: {
        balancePaise: toPaise(86400),
        updatedAt: nowIso,
        transactions: [
          { txnId: 'TXN-MOCK-BIZ-901234', amountPaise: toPaise(14200), type: 'credit', status: 'successful', paymentSource: 'paytm', category: 'Sales', entityId: 'business', timestamp: new Date(Date.now() - 4 * 3_600_000).toISOString(), merchant: { name: 'POS Counter UPI Batch', upiId: 'pos.settlement@mock' } },
          { txnId: 'TXN-MOCK-BIZ-882019', amountPaise: toPaise(6400), type: 'debit', status: 'successful', paymentSource: 'finos', category: 'Inventory', entityId: 'business', timestamp: new Date(Date.now() - 28 * 3_600_000).toISOString(), merchant: { name: 'PackCraft Corrugated Co.', upiId: 'packcraft@mock' } }
        ].map((t) => normalizeTransaction(t, { profileId: 'business' })),
        modules: {
          cashFlow: {
            todaySales: 14200,
            pendingReceivables: 27700,
            upcomingOutflows: 38500,
            hasShortageRisk: true
          },
          invoices: [
            { id: 'INV-204', client: 'Apex Retail Hub', amount: 18500, overdue: true, collected: false },
            { id: 'INV-209', client: 'Metro Roasters Cafe', amount: 9200, overdue: false, collected: false }
          ],
          inventoryExpenses: [
            { id: 'exp_pkg', vendor: 'PackCraft Corrugated Co.', amount: 6400 },
            { id: 'exp_log', vendor: 'SwiftLine Logistics', amount: 4200 }
          ]
        }
      }
    },

    ramesh: {
      profileId: 'ramesh',
      displayName: 'Ramesh Kumar',
      subtitle: 'Frequent traveller & mobile/broadband recharges',
      identity: {
        persona: 'professional',
        roles: ['commuter', 'personal_payer'],
        ageGroup: 'above_18',
        controlMode: 'own_controlled',
        occupation: 'Field Sales Executive',
        responsibilities: ['Daily travel & cabs', 'Fuel & tolls', 'Mobile & broadband recharges'],
        enabledSpaces: { personal: true, family: false, business: false, investments: false }
      },
      familyMembers: [],
      permissions: [
        'upi:initiate_demo_payment',
        'security:view_controls',
        'pro:pay_bills',
        'student:pay_travel'
      ],
      intent: {
        goals: [
          { key: 'travel_cap', title: 'Keep monthly travel & fuel under ₹8,000', priority: 'high' }
        ],
        priorities: ['travel_pass', 'emis_subscriptions'],
        pinnedFeatures: [],
        dismissedFeatures: []
      },
      financialSnapshot: {
        balancePaise: toPaise(18400),
        updatedAt: nowIso,
        transactions: [
          { txnId: 'TXN-RAM-101', amountPaise: toPaise(1240), type: 'debit', status: 'successful', paymentSource: 'finos', category: 'Travel', entityId: 'personal', timestamp: new Date(Date.now() - 2 * 3_600_000).toISOString(), merchant: { name: 'IndiGo Shuttle & Metro', upiId: 'metro.rail@mock' } },
          { txnId: 'TXN-RAM-102', amountPaise: toPaise(799), type: 'debit', status: 'successful', paymentSource: 'google_pay', category: 'Recharge', entityId: 'personal', timestamp: new Date(Date.now() - 10 * 3_600_000).toISOString(), merchant: { name: 'Jio 5G Unlimited Recharge', upiId: 'jio.recharge@mock' } },
          { txnId: 'TXN-RAM-103', amountPaise: toPaise(2150), type: 'debit', status: 'successful', paymentSource: 'phonepe', category: 'Travel', entityId: 'personal', timestamp: new Date(Date.now() - 32 * 3_600_000).toISOString(), merchant: { name: 'HPCL Highway Fuel', upiId: 'hpcl.fuel@mock' } },
          { txnId: 'TXN-RAM-104', amountPaise: toPaise(599), type: 'debit', status: 'successful', paymentSource: 'finos', category: 'Recharge', entityId: 'personal', timestamp: new Date(Date.now() - 72 * 3_600_000).toISOString(), merchant: { name: 'Airtel Fiber Broadband', upiId: 'airtel.fiber@mock' } }
        ].map((t) => normalizeTransaction(t, { profileId: 'ramesh' })),
        modules: {
          travelPass: { metroBalance: 450, monthlyTravelCap: 8000, travelSpent: 5420 },
          bills: [
            { id: 'bill_jio', title: 'Jio 5G Mobile Plan', amount: 799, dueInDays: 3 },
            { id: 'bill_fastag', title: 'FASTag Toll Auto-Topup', amount: 1000, dueInDays: 5 }
          ]
        }
      }
    },

    ashok: {
      profileId: 'ashok',
      displayName: 'Ashok Verma',
      subtitle: 'Focused on daily groceries & household essentials',
      identity: {
        persona: 'professional',
        roles: ['home_shopper', 'personal_payer'],
        ageGroup: 'above_18',
        controlMode: 'own_controlled',
        occupation: 'Retired Bank Officer',
        responsibilities: ['Daily groceries', 'Fresh produce & dairy'],
        enabledSpaces: { personal: true, family: false, business: false, investments: false }
      },
      familyMembers: [],
      permissions: ['upi:initiate_demo_payment', 'security:view_controls', 'pro:pay_bills'],
      intent: {
        goals: [
          { key: 'grocery_budget', title: 'Stay within ₹9,000 monthly groceries', priority: 'high' }
        ],
        priorities: ['monthly_budget'],
        pinnedFeatures: [],
        dismissedFeatures: []
      },
      financialSnapshot: {
        balancePaise: toPaise(15200),
        updatedAt: nowIso,
        transactions: [
          { txnId: 'TXN-ASH-201', amountPaise: toPaise(1420), type: 'debit', status: 'successful', paymentSource: 'finos', category: 'Groceries', entityId: 'personal', timestamp: new Date(Date.now() - 3 * 3_600_000).toISOString(), merchant: { name: 'FreshBasket Supermart', upiId: 'freshbasket@mock' } },
          { txnId: 'TXN-ASH-202', amountPaise: toPaise(680), type: 'debit', status: 'successful', paymentSource: 'google_pay', category: 'Groceries', entityId: 'personal', timestamp: new Date(Date.now() - 20 * 3_600_000).toISOString(), merchant: { name: 'Nandini Daily Dairy', upiId: 'nandinidairy@mock' } },
          { txnId: 'TXN-ASH-203', amountPaise: toPaise(2390), type: 'debit', status: 'successful', paymentSource: 'finos', category: 'Groceries', entityId: 'personal', timestamp: new Date(Date.now() - 50 * 3_600_000).toISOString(), merchant: { name: 'DMart Neighbourhood', upiId: 'dmart@mock' } }
        ].map((t) => normalizeTransaction(t, { profileId: 'ashok' })),
        modules: {
          groceryBudget: { budget: 9000, spent: 4490 }
        }
      }
    },

    vikram: {
      profileId: 'vikram',
      displayName: 'Vikram Sharma',
      subtitle: 'SIP wealth builder & family finance planner',
      identity: {
        persona: 'professional',
        roles: ['investor', 'parent', 'family_manager'],
        ageGroup: 'above_18',
        controlMode: 'own_controlled',
        occupation: 'Senior Product Architect',
        responsibilities: ['Monthly SIP investments', 'Family allowances', 'Child education savings'],
        enabledSpaces: { personal: true, family: true, business: false, investments: true }
      },
      familyMembers: [
        { id: 'vikram_priya', name: 'Priya Sharma', relationship: 'spouse', ageGroup: 'above_18', monthlyAllowance: 12000 },
        { id: 'vikram_aarav', name: 'Aarav Sharma', relationship: 'child', ageGroup: 'below_18', monthlyAllowance: 1500 },
        { id: 'vikram_kavya', name: 'Kavya Sharma', relationship: 'parent', ageGroup: 'above_18', monthlyAllowance: 6000 }
      ],
      permissions: [
        'upi:initiate_demo_payment',
        'security:view_controls',
        'pro:invest_sip',
        'parent:resolve_approvals',
        'parent:send_allowance'
      ],
      intent: {
        goals: [
          { key: 'sip_wealth', title: 'Invest ₹25,000/mo across Index & Flexi-cap SIPs', priority: 'high' },
          { key: 'family_security', title: 'Manage household allowances smoothly', priority: 'high' }
        ],
        priorities: ['investments', 'child_approvals'],
        pinnedFeatures: [],
        dismissedFeatures: []
      },
      financialSnapshot: {
        balancePaise: toPaise(64500),
        updatedAt: nowIso,
        transactions: [
          { txnId: 'TXN-VIK-301', amountPaise: toPaise(15000), type: 'internal_transfer', status: 'successful', paymentSource: 'finos', category: 'Investments', entityId: 'internal_transfer', timestamp: new Date(Date.now() - 5 * 3_600_000).toISOString(), merchant: { name: 'Nifty 50 Index SIP', upiId: 'nifty50.sip@mock' } },
          { txnId: 'TXN-VIK-302', amountPaise: toPaise(12000), type: 'debit', status: 'successful', paymentSource: 'finos', category: 'Family', entityId: 'personal', timestamp: new Date(Date.now() - 26 * 3_600_000).toISOString(), merchant: { name: 'Priya Sharma (Spouse)', upiId: 'priya@mockbank' } },
          { txnId: 'TXN-VIK-303', amountPaise: toPaise(1500), type: 'debit', status: 'successful', paymentSource: 'finos', category: 'Allowance', entityId: 'personal', timestamp: new Date(Date.now() - 48 * 3_600_000).toISOString(), merchant: { name: 'Aarav Sharma (Child)', upiId: 'aarav.teen@mockbank' } }
        ].map((t) => normalizeTransaction(t, { profileId: 'vikram' })),
        modules: {
          portfolio: { value: 485000, monthlySip: 25000, gainPercent: '+15.4%' }
        }
      }
    },

    velraj: {
      profileId: 'velraj',
      displayName: 'Velraj Nair',
      subtitle: 'Personal wealth, family & retail business operations',
      identity: {
        persona: 'business',
        roles: ['business_owner', 'investor', 'family_manager'],
        ageGroup: 'above_18',
        controlMode: 'own_controlled',
        occupation: 'Retail & Wholesale Founder',
        responsibilities: ['Supplier payments', 'Customer collections', 'Family & SIP investments'],
        enabledSpaces: { personal: true, family: true, business: true, investments: true }
      },
      familyMembers: [
        { id: 'velraj_lakshmi', name: 'Lakshmi Nair', relationship: 'spouse', ageGroup: 'above_18', monthlyAllowance: 18000 },
        { id: 'velraj_karthik', name: 'Karthik Nair', relationship: 'child', ageGroup: 'below_18', monthlyAllowance: 3500 },
        { id: 'velraj_sundaram', name: 'Sundaram Nair', relationship: 'parent', ageGroup: 'above_18', monthlyAllowance: 10000 }
      ],
      permissions: [
        'upi:initiate_demo_payment',
        'security:view_controls',
        'business:collect_qr',
        'business:view_cashflow',
        'business:collect_invoices',
        'business:pay_suppliers',
        'pro:invest_sip',
        'parent:send_allowance'
      ],
      intent: {
        goals: [
          { key: 'biz_working_capital', title: 'Maintain ₹50,000+ supplier buffer', priority: 'high' },
          { key: 'velraj_sip', title: 'Grow business surplus into Index SIPs', priority: 'medium' }
        ],
        priorities: ['cash_flow_prediction', 'invoices_pending', 'investments'],
        pinnedFeatures: [],
        dismissedFeatures: []
      },
      financialSnapshot: {
        balancePaise: toPaise(112500),
        updatedAt: nowIso,
        transactions: [
          { txnId: 'TXN-VEL-401', amountPaise: toPaise(18500), type: 'credit', status: 'successful', paymentSource: 'paytm', category: 'Sales', entityId: 'business', timestamp: new Date(Date.now() - 3 * 3_600_000).toISOString(), merchant: { name: 'Urban Craft Cafe (Client)', upiId: 'urbancraft@mock' } },
          { txnId: 'TXN-VEL-402', amountPaise: toPaise(14500), type: 'debit', status: 'successful', paymentSource: 'finos', category: 'Supplier Payment', entityId: 'business', timestamp: new Date(Date.now() - 18 * 3_600_000).toISOString(), merchant: { name: 'Metro Paper & Packaging', upiId: 'metropack@mock' } },
          { txnId: 'TXN-VEL-403', amountPaise: toPaise(10000), type: 'internal_transfer', status: 'successful', paymentSource: 'finos', category: 'Investments', entityId: 'internal_transfer', timestamp: new Date(Date.now() - 36 * 3_600_000).toISOString(), merchant: { name: 'Parag Parikh Flexi SIP', upiId: 'ppfas.sip@mock' } },
          { txnId: 'TXN-VEL-404', amountPaise: toPaise(3500), type: 'debit', status: 'successful', paymentSource: 'finos', category: 'Allowance', entityId: 'personal', timestamp: new Date(Date.now() - 60 * 3_600_000).toISOString(), merchant: { name: 'Karthik Nair (Child)', upiId: 'karthik.teen@mockbank' } }
        ].map((t) => normalizeTransaction(t, { profileId: 'velraj' })),
        modules: {
          cashFlow: { todaySales: 18500, pendingReceivables: 27900, upcomingOutflows: 26500, hasShortageRisk: false }
        }
      }
    }
  };
}

function buildSeedEvents(now = new Date()) {
  const oneHourAgo = new Date(now.getTime() - 3_600_000).toISOString();
  const twoHoursAgo = new Date(now.getTime() - 7_200_000).toISOString();
  const threeHoursAgo = new Date(now.getTime() - 10_800_000).toISOString();

  return {
    student_hostel: [
      {
        eventId: 'seed_hostel_1',
        profileId: 'student_hostel',
        eventType: 'feature_opened',
        featureId: 'food_budget',
        timestamp: oneHourAgo,
        metadata: { source: 'seed' }
      },
      {
        eventId: 'seed_hostel_2',
        profileId: 'student_hostel',
        eventType: 'quick_action_selected',
        featureId: 'split_bills',
        timestamp: twoHoursAgo,
        metadata: { source: 'seed' }
      },
      {
        eventId: 'seed_hostel_3',
        profileId: 'student_hostel',
        eventType: 'payment_completed',
        featureId: 'food_budget',
        timestamp: threeHoursAgo,
        metadata: { category: 'Food' }
      }
    ],
    student_dayscholar: [
      {
        eventId: 'seed_day_1',
        profileId: 'student_dayscholar',
        eventType: 'feature_opened',
        featureId: 'travel_pass',
        timestamp: oneHourAgo,
        metadata: { source: 'seed' }
      },
      {
        eventId: 'seed_day_2',
        profileId: 'student_dayscholar',
        eventType: 'quick_action_selected',
        featureId: 'travel_pass',
        timestamp: twoHoursAgo,
        metadata: { source: 'seed' }
      },
      {
        eventId: 'seed_day_3',
        profileId: 'student_dayscholar',
        eventType: 'payment_completed',
        featureId: 'travel_pass',
        timestamp: threeHoursAgo,
        metadata: { category: 'Travel' }
      }
    ]
  };
}

function buildSeedApprovals() {
  const art = createApprovalRecord({
    requestId: 'req_art',
    teenProfileId: 'teenager',
    parentProfileId: 'parent',
    paymentIntentId: 'intent_seed_art',
    merchant: { id: 'teen_hobby', name: 'Campus Hobby Store', upiId: 'hobbydemo@mock', category: 'Books' },
    amountPaise: toPaise(650),
    note: 'Art Supplies Bundle'
  });
  const books = createApprovalRecord({
    requestId: 'req_books',
    teenProfileId: 'teenager',
    parentProfileId: 'parent',
    paymentIntentId: 'intent_seed_books',
    merchant: { id: 'teen_fair', name: 'Scholastic Mock Fair', upiId: 'bookfair@mock', category: 'Books' },
    amountPaise: toPaise(400),
    note: 'School Book Fair Pass'
  });
  return {
    [art.requestId]: art,
    [books.requestId]: books
  };
}

export class InMemoryDemoRepository extends ProfileRepository {
  constructor() {
    super();
    this.resetAll();
  }

  resetAll() {
    this.profiles = buildSeedProfiles();
    this.eventsByProfile = buildSeedEvents();
    this.lastOrderByProfile = {};
    this.approvals = buildSeedApprovals();
    this.learnedRulesByProfile = {};
    this.categoryDecisionsByProfile = {};
    this.weeklyAggregatesByProfile = {};
    this.forecastsByProfile = {};
    this.webhookInbox = new Map();
    this.paymentStates = new Map();
    this.reconciliationTasks = new Map();
  }

  async listApprovals(profileId = null) {
    const nowMs = Date.now();
    const list = Object.values(this.approvals)
      .map((a) => normalizeApprovalExpiry(a, nowMs))
      .sort((a, b) => Date.parse(b.createdAt) - Date.parse(a.createdAt));

    for (const item of list) {
      this.approvals[item.requestId] = item;
    }

    if (!profileId) return clone(list);
    const resolved = this.resolveProfileId(profileId);
    return clone(
      list.filter((a) => a.teenProfileId === resolved || a.parentProfileId === resolved)
    );
  }

  async getApprovalById(requestId) {
    const found = this.approvals[requestId];
    if (!found) return null;
    const normalized = normalizeApprovalExpiry(found, Date.now());
    this.approvals[requestId] = normalized;
    return clone(normalized);
  }

  async saveApproval(record) {
    this.approvals[record.requestId] = clone(record);
    // Sync legacy module summary arrays for Teenager & Parent insight generators
    this.syncApprovalModules();
    return clone(record);
  }

  syncApprovalModules() {
    const all = Object.values(this.approvals);
    if (this.profiles.teenager) {
      this.profiles.teenager.financialSnapshot.modules.parentalApprovals = all.map((a) => ({
        id: a.requestId,
        item: a.note || a.merchant.name,
        merchant: a.merchant.name,
        amount: Math.round(a.amountPaise / 100),
        status: a.status
      }));
    }
    if (this.profiles.parent) {
      this.profiles.parent.financialSnapshot.modules.childApprovals = all.map((a) => ({
        id: a.requestId,
        childName: 'Aarav (Teen)',
        item: a.note || a.merchant.name,
        merchant: a.merchant.name,
        amount: Math.round(a.amountPaise / 100),
        status: a.status
      }));
    }
  }

  async getLearnedRules(profileId) {
    const resolved = this.resolveProfileId(profileId);
    return clone(this.learnedRulesByProfile[resolved] || {});
  }

  async listCategoryDecisions(profileId) {
    const resolved = this.resolveProfileId(profileId);
    return clone(this.categoryDecisionsByProfile[resolved] || []);
  }

  async getLatestDecisionsByTxn(profileId) {
    const resolved = this.resolveProfileId(profileId);
    return resolveLatestDecisionsByTxn(this.categoryDecisionsByProfile[resolved] || []);
  }

  async saveCategoryDecision(profileId, decision) {
    const resolved = this.resolveProfileId(profileId);
    if (!this.categoryDecisionsByProfile[resolved]) {
      this.categoryDecisionsByProfile[resolved] = [];
    }
    const stored = { ...clone(decision), profileId: resolved };
    this.categoryDecisionsByProfile[resolved].push(stored);
    delete this.weeklyAggregatesByProfile[resolved];
    delete this.forecastsByProfile[resolved];
    return clone(stored);
  }

  async getFeedbackExamples(profileId) {
    const resolved = this.resolveProfileId(profileId);
    const profile = this.profiles[resolved];
    const txns = profile?.financialSnapshot?.transactions || [];
    const txnMap = new Map(txns.map((t) => [t.txnId, t]));
    const decisions = this.categoryDecisionsByProfile[resolved] || [];
    const examples = [];

    for (const dec of decisions) {
      if (dec.stage !== 'user_correction' && dec.reasonCode !== 'learned_from_correction') continue;
      const txn = txnMap.get(dec.txnId);
      if (!txn) continue;
      examples.push({
        category: dec.finalCategory,
        entityType: dec.entityType,
        merchant: txn.merchant || {},
        note: txn.note || '',
        amountPaise: Number(txn.amountPaise || 0)
      });
    }

    for (const [key, rule] of Object.entries(this.learnedRulesByProfile[resolved] || {})) {
      examples.push({
        category: rule.category,
        entityType: rule.entityType || 'personal',
        merchant: { name: rule.merchantName || key, upiId: key.includes('@') ? key : '' },
        note: rule.note || '',
        amountPaise: Number(rule.amountPaise || 0)
      });
    }
    return examples;
  }

  materializeTxnWithDecision(rawTxn, decisionsByTxn) {
    const dec = decisionsByTxn[rawTxn.txnId];
    if (!dec) {
      return {
        ...clone(rawTxn),
        ledgerCategory: rawTxn.category,
        categoryDecision: null
      };
    }
    return {
      ...clone(rawTxn),
      ledgerCategory: rawTxn.category,
      category: dec.finalCategory,
      entityId: dec.entityType,
      entityType: dec.entityType,
      ambiguous: Boolean(dec.needsUserInput),
      categoryDecision: clone(dec)
    };
  }

  async saveLearnedRule(profileId, { merchantKey, category, entityType, txnId, merchantName = '', note = '', amountPaise = 0 }) {
    const resolved = this.resolveProfileId(profileId);
    if (!this.learnedRulesByProfile[resolved]) {
      this.learnedRulesByProfile[resolved] = {};
    }

    const profile = this.profiles[resolved];
    const txn = profile && txnId
      ? profile.financialSnapshot.transactions.find((t) => t.txnId === txnId)
      : null;

    if (merchantKey) {
      this.learnedRulesByProfile[resolved][String(merchantKey).toLowerCase()] = {
        category,
        entityType: entityType || 'personal',
        merchantName: merchantName || txn?.merchant?.name || merchantKey,
        note: note || txn?.note || '',
        amountPaise: amountPaise || txn?.amountPaise || 0
      };
    }

    // Immutable ledger rule: never mutate raw txn.category/entityType; append linked category decision record.
    if (profile && txnId && txn) {
      const latestMap = resolveLatestDecisionsByTxn(this.categoryDecisionsByProfile[resolved] || []);
      const prior = latestMap[txnId];
      const decision = buildCategoryDecisionRecord({
        profileId: resolved,
        txnId,
        supersedesDecisionId: prior?.decisionId || null,
        prediction: {
          category,
          predictedCategory: prior?.predictedCategory || txn.category,
          entityType: entityType || prior?.entityType || txn.entityId || 'personal',
          confidence: 0.99,
          needsUserInput: false,
          stage: 'user_correction',
          reasonCode: 'learned_from_correction',
          reason: 'learned from your correction',
          topFeatures: []
        }
      });
      await this.saveCategoryDecision(resolved, decision);
    }
    return clone(this.learnedRulesByProfile[resolved]);
  }

  resolveProfileId(profileId) {
    if (profileId === 'student') return 'student_hostel';
    if (profileId === 'teen') return 'teenager';
    if (profileId === 'pro') return 'professional';
    return profileId;
  }

  async updateProfileSettings(profileId, settings) {
    const resolved = this.resolveProfileId(profileId);
    const target = this.profiles[resolved];
    if (!target) return null;

    if (typeof settings.displayName === 'string') target.displayName = settings.displayName;
    if (typeof settings.occupation === 'string') target.identity.occupation = settings.occupation;
    if (settings.enabledSpaces && typeof settings.enabledSpaces === 'object') {
      target.identity.enabledSpaces = {
        ...(target.identity.enabledSpaces || { personal: true, family: true, business: true, investments: true }),
        ...settings.enabledSpaces
      };
    }
    if (Array.isArray(settings.responsibilities)) target.identity.responsibilities = clone(settings.responsibilities);
    if (Array.isArray(settings.familyMembers) && target.identity.controlMode === 'own_controlled') {
      target.familyMembers = clone(settings.familyMembers);
    }
    if (Array.isArray(settings.goals)) target.intent.goals = clone(settings.goals);
    if (Array.isArray(settings.priorities)) target.intent.priorities = [...new Set(settings.priorities)];
    if (Array.isArray(settings.pinnedFeatures)) target.intent.pinnedFeatures = [...new Set(settings.pinnedFeatures)];
    if (
      typeof settings.approvalThreshold === 'number' &&
      target.identity.controlMode === 'own_controlled'
    ) {
      target.financialSnapshot.modules.spendingLimit = {
        ...(target.financialSnapshot.modules.spendingLimit || { limit: 1000, spent: 0 }),
        approvalThreshold: settings.approvalThreshold
      };
    }

    return clone(target);
  }

  async listProfiles() {
    return Object.values(this.profiles).map((p) => ({
      profileId: p.profileId,
      displayName: p.displayName,
      subtitle: p.subtitle,
      persona: p.identity.persona,
      roles: p.identity.roles,
      balancePaise: p.financialSnapshot.balancePaise
    }));
  }

  async getProfileById(profileId) {
    const resolved = this.resolveProfileId(profileId);
    const found = this.profiles[resolved];
    return found ? clone(found) : null;
  }

  async updatePreferences(profileId, preferences) {
    const resolved = this.resolveProfileId(profileId);
    const target = this.profiles[resolved];
    if (!target) return null;

    if (Array.isArray(preferences.pinnedFeatures)) {
      target.intent.pinnedFeatures = [...new Set(preferences.pinnedFeatures)];
    }
    if (Array.isArray(preferences.dismissedFeatures)) {
      target.intent.dismissedFeatures = [...new Set(preferences.dismissedFeatures)];
    }
    if (Array.isArray(preferences.priorities)) {
      target.intent.priorities = [...new Set(preferences.priorities)];
    }
    if (Array.isArray(preferences.goals)) {
      target.intent.goals = clone(preferences.goals);
    }

    return clone(target);
  }

  async getFinancialSnapshot(profileId) {
    const resolved = this.resolveProfileId(profileId);
    const found = this.profiles[resolved];
    if (!found) return null;
    const decisionsByTxn = resolveLatestDecisionsByTxn(this.categoryDecisionsByProfile[resolved] || []);
    const snap = clone(found.financialSnapshot);
    snap.transactions = (snap.transactions || []).map((t) =>
      this.materializeTxnWithDecision(t, decisionsByTxn)
    );
    return snap;
  }

  async saveDemoSnapshot(profileId, snapshot) {
    const resolved = this.resolveProfileId(profileId);
    const found = this.profiles[resolved];
    if (!found) return null;

    found.financialSnapshot = {
      ...found.financialSnapshot,
      ...clone(snapshot),
      updatedAt: new Date().toISOString()
    };
    delete this.weeklyAggregatesByProfile[resolved];
    delete this.forecastsByProfile[resolved];
    return this.getFinancialSnapshot(resolved);
  }

  async getLastRankedOrder(profileId) {
    const resolved = this.resolveProfileId(profileId);
    return clone(this.lastOrderByProfile[resolved] || []);
  }

  async saveLastRankedOrder(profileId, order) {
    const resolved = this.resolveProfileId(profileId);
    this.lastOrderByProfile[resolved] = [...order];
  }

  async listTransactions(profileId) {
    const resolved = this.resolveProfileId(profileId);
    const found = this.profiles[resolved];
    if (!found) return null;
    const decisionsByTxn = resolveLatestDecisionsByTxn(this.categoryDecisionsByProfile[resolved] || []);
    return (found.financialSnapshot.transactions || []).map((t) =>
      this.materializeTxnWithDecision(t, decisionsByTxn)
    );
  }

  async getTransactionById(profileId, txnId) {
    const resolved = this.resolveProfileId(profileId);
    const found = this.profiles[resolved];
    if (!found) return null;
    const txn = (found.financialSnapshot.transactions || []).find((t) => t.txnId === txnId);
    if (!txn) return null;
    const decisionsByTxn = resolveLatestDecisionsByTxn(this.categoryDecisionsByProfile[resolved] || []);
    return this.materializeTxnWithDecision(txn, decisionsByTxn);
  }

  async updateTransactionFields(profileId, txnId, updates) {
    const resolved = this.resolveProfileId(profileId);
    const found = this.profiles[resolved];
    if (!found) return null;
    const txns = found.financialSnapshot.transactions || [];
    const idx = txns.findIndex((t) => t.txnId === txnId);
    if (idx === -1) return null;

    const current = txns[idx];
    // Allow non-classification annotation fields without mutating immutable category/entity/amount/UTR
    const next = {
      ...current,
      ...(typeof updates.note === 'string' ? { note: updates.note } : {}),
      ...(updates.subcategory !== undefined ? { subcategory: updates.subcategory } : {})
    };
    txns[idx] = next;

    if (typeof updates.category === 'string' || updates.entityId) {
      const latestMap = resolveLatestDecisionsByTxn(this.categoryDecisionsByProfile[resolved] || []);
      const prior = latestMap[txnId];
      const decision = buildCategoryDecisionRecord({
        profileId: resolved,
        txnId,
        supersedesDecisionId: prior?.decisionId || null,
        prediction: {
          category: typeof updates.category === 'string' ? updates.category : (prior?.finalCategory || current.category),
          predictedCategory: prior?.predictedCategory || current.category,
          entityType: updates.entityId || prior?.entityType || current.entityId || 'personal',
          confidence: 0.99,
          needsUserInput: false,
          stage: 'user_correction',
          reasonCode: 'learned_from_correction',
          reason: 'learned from your correction',
          topFeatures: []
        }
      });
      await this.saveCategoryDecision(resolved, decision);
    }

    const decisionsByTxn = resolveLatestDecisionsByTxn(this.categoryDecisionsByProfile[resolved] || []);
    return this.materializeTxnWithDecision(next, decisionsByTxn);
  }

  async saveTransactionsAndBalance(profileId, nextTransactions, nextBalancePaise) {
    const resolved = this.resolveProfileId(profileId);
    const found = this.profiles[resolved];
    if (!found) return null;
    found.financialSnapshot.transactions = clone(nextTransactions);
    if (typeof nextBalancePaise === 'number') {
      found.financialSnapshot.balancePaise = nextBalancePaise;
    }
    found.financialSnapshot.updatedAt = new Date().toISOString();
    delete this.weeklyAggregatesByProfile[resolved];
    delete this.forecastsByProfile[resolved];
    return this.getFinancialSnapshot(resolved);
  }

  async rebuildWeeklyAggregates(profileId) {
    const resolved = this.resolveProfileId(profileId);
    const found = this.profiles[resolved];
    if (!found) return { rows: [], weeks: [] };
    const decisionsByTxn = resolveLatestDecisionsByTxn(this.categoryDecisionsByProfile[resolved] || []);
    const view = buildWeeklyCategoryView(found.financialSnapshot.transactions || [], decisionsByTxn);
    this.weeklyAggregatesByProfile[resolved] = view;
    return clone(view);
  }

  async getAggregates(profileId) {
    const resolved = this.resolveProfileId(profileId);
    const weekly = this.weeklyAggregatesByProfile[resolved] || (await this.rebuildWeeklyAggregates(resolved));
    return {
      daily: [],
      monthly: [],
      weekly: clone(weekly)
    };
  }

  async getSavedForecast(profileId) {
    const resolved = this.resolveProfileId(profileId);
    return this.forecastsByProfile[resolved] ? clone(this.forecastsByProfile[resolved]) : null;
  }

  async saveForecast(profileId, forecast) {
    const resolved = this.resolveProfileId(profileId);
    this.forecastsByProfile[resolved] = clone(forecast);
    return clone(forecast);
  }

  /**
   * Guarantees idempotent ingestion via (source, eventId) webhook_inbox deduplication,
   * atomic payment_states transition checks, and ledger event appending.
   */
  async ingestEvent(event = {}) {
    if (process.env.ENABLE_INGESTION !== 'true') {
      throw new Error('Ingestion layer is disabled (set ENABLE_INGESTION=true)');
    }
    const source = String(event.source || 'webhook').trim();
    const eventId = String(event.eventId || '').trim();
    if (!source || !eventId) {
      throw new Error('ingestEvent requires non-empty source and eventId');
    }
    const txnRef = String(event.txnRef || event.txId || eventId).trim();
    const targetState = String(event.targetState || event.state || '').trim().toUpperCase();
    const resolvedProfileId = event.profileId ? this.resolveProfileId(event.profileId) : null;
    const receivedAt = event.receivedAt || new Date().toISOString();
    const payload = event.payload !== undefined ? event.payload : event;

    const inboxKey = `${source}::${eventId}`;
    const existingStateRec = this.paymentStates.get(txnRef) || null;
    const previousState = existingStateRec ? existingStateRec.state : null;

    if (this.webhookInbox.has(inboxKey)) {
      return {
        status: 'duplicate',
        source,
        eventId,
        txnRef,
        state: previousState,
        previousState
      };
    }

    this.webhookInbox.set(inboxKey, {
      source,
      eventId,
      profileId: resolvedProfileId,
      payload: clone(payload),
      receivedAt
    });

    const transition = applyPaymentTransition(previousState, targetState);

    if (!transition.allowed) {
      return {
        status: 'ignored_stale',
        source,
        eventId,
        txnRef,
        state: transition.nextState,
        previousState: transition.previousState
      };
    }

    this.paymentStates.set(txnRef, {
      txnRef,
      profileId: resolvedProfileId || existingStateRec?.profileId || null,
      state: transition.nextState,
      updatedAt: receivedAt
    });

    if (resolvedProfileId) {
      if (!this.eventsByProfile[resolvedProfileId]) {
        this.eventsByProfile[resolvedProfileId] = [];
      }
      this.eventsByProfile[resolvedProfileId].unshift({
        eventId: event.ledgerEventId || `ingest_${source}_${eventId}`,
        profileId: resolvedProfileId,
        eventType: event.eventType || `payment_${transition.nextState.toLowerCase()}`,
        featureId: event.featureId || 'payments',
        timestamp: receivedAt,
        metadata: {
          ...clone(event.metadata || {}),
          source,
          eventId,
          txnRef,
          previousState: transition.previousState,
          state: transition.nextState
        },
        rankingWeightMultiplier: event.rankingWeightMultiplier ?? 1.0
      });
    }

    return {
      status: 'applied',
      source,
      eventId,
      txnRef,
      state: transition.nextState,
      previousState: transition.previousState
    };
  }

  /**
   * Derives balance and status views from payment_states where ONLY 'SUCCESS' counts.
   */
  async getPaymentStateDerivedView(profileId, baseBalancePaise = null) {
    if (process.env.ENABLE_INGESTION !== 'true') {
      throw new Error('Ingestion layer is disabled (set ENABLE_INGESTION=true)');
    }
    const resolved = this.resolveProfileId(profileId);
    const effectiveBase =
      baseBalancePaise !== null && baseBalancePaise !== undefined
        ? Number(baseBalancePaise)
        : Number(this.profiles[resolved]?.financialSnapshot?.balancePaise ?? 0);

    const payloadByTxnRef = new Map();
    for (const item of this.webhookInbox.values()) {
      const p = item.payload || {};
      const ref = String(p.txnRef || p.txId || item.eventId || '').trim();
      if (!ref) continue;
      const hasAmount = p.amountPaise !== undefined || p.amount_paise !== undefined;
      const existing = payloadByTxnRef.get(ref);
      if (!existing || (hasAmount && !existing.hasAmount) || (hasAmount === existing.hasAmount && item.receivedAt >= existing.receivedAt)) {
        payloadByTxnRef.set(ref, { payload: p, hasAmount, receivedAt: item.receivedAt });
      }
    }

    const states = [];
    for (const rec of this.paymentStates.values()) {
      if (rec.profileId !== resolved) continue;
      const meta = payloadByTxnRef.get(rec.txnRef)?.payload || {};
      states.push({
        txnRef: rec.txnRef,
        profileId: rec.profileId,
        state: rec.state,
        type: String(meta.type || 'debit').toLowerCase(),
        amountPaise: Number(meta.amountPaise ?? meta.amount_paise ?? 0),
        updatedAt: rec.updatedAt
      });
    }

    return {
      profileId: resolved,
      ...deriveBalanceAndViews(states, effectiveBase),
      states: clone(states)
    };
  }

  /**
   * Returns terminal SUCCESS items derived from payment_states + webhook_inbox (never edits ledger).
   */
  async getLedgerSuccessItems(profileId = null) {
    if (process.env.ENABLE_INGESTION !== 'true') {
      throw new Error('Ingestion layer is disabled (set ENABLE_INGESTION=true)');
    }
    const resolvedFilter = profileId ? this.resolveProfileId(profileId) : null;

    const payloadByTxnRef = new Map();
    for (const item of this.webhookInbox.values()) {
      const p = item.payload || {};
      const ref = String(p.txnRef || p.txId || item.eventId || '').trim();
      if (!ref) continue;
      const hasAmount = p.amountPaise !== undefined || p.amount_paise !== undefined;
      const existing = payloadByTxnRef.get(ref);
      if (!existing || (hasAmount && !existing.hasAmount) || (hasAmount === existing.hasAmount && item.receivedAt >= existing.receivedAt)) {
        payloadByTxnRef.set(ref, { payload: p, hasAmount, receivedAt: item.receivedAt });
      }
    }

    const results = [];
    for (const rec of this.paymentStates.values()) {
      if (rec.state !== 'SUCCESS') continue;
      if (resolvedFilter && rec.profileId !== resolvedFilter) continue;
      const meta = payloadByTxnRef.get(rec.txnRef)?.payload || {};
      results.push({
        txnRef: rec.txnRef,
        profileId: rec.profileId,
        state: rec.state,
        type: String(meta.type || 'debit').toLowerCase(),
        amountPaise: Math.round(Number(meta.amountPaise ?? meta.amount_paise ?? 0)),
        updatedAt: rec.updatedAt
      });
    }
    return clone(results);
  }

  /**
   * Persists reconciliation tasks idempotently without modifying any ledger table.
   */
  async upsertReconciliationTasks(tasks = []) {
    if (process.env.ENABLE_INGESTION !== 'true') {
      throw new Error('Ingestion layer is disabled (set ENABLE_INGESTION=true)');
    }
    const nowIso = new Date().toISOString();
    const saved = [];
    for (const task of tasks) {
      const key = `${task.txnRef}::${task.mismatchType}`;
      const existing = this.reconciliationTasks.get(key);
      const record = {
        taskId: existing?.taskId || task.taskId || `recon_${task.txnRef}_${task.mismatchType}`,
        txnRef: task.txnRef,
        profileId: task.profileId ? this.resolveProfileId(task.profileId) : null,
        mismatchType: task.mismatchType,
        expectedAmountPaise: task.expectedAmountPaise ?? null,
        actualAmountPaise: task.actualAmountPaise ?? null,
        expectedState: task.expectedState ?? null,
        actualState: task.actualState ?? null,
        status: task.status || existing?.status || 'open',
        details: clone(task.details || {}),
        createdAt: existing?.createdAt || nowIso,
        updatedAt: nowIso
      };
      this.reconciliationTasks.set(key, record);
      saved.push(clone(record));
    }
    return saved;
  }

  async listReconciliationTasks(profileId = null) {
    if (process.env.ENABLE_INGESTION !== 'true') {
      throw new Error('Ingestion layer is disabled (set ENABLE_INGESTION=true)');
    }
    const resolvedFilter = profileId ? this.resolveProfileId(profileId) : null;
    const all = [...this.reconciliationTasks.values()];
    return clone(resolvedFilter ? all.filter((t) => t.profileId === resolvedFilter) : all);
  }
}

export class InMemoryEventRepository extends EventRepository {
  constructor(demoRepo) {
    super();
    this.demoRepo = demoRepo;
  }

  async listEventsByProfile(profileId) {
    const resolved = this.demoRepo.resolveProfileId(profileId);
    return clone(this.demoRepo.eventsByProfile[resolved] || []);
  }

  async appendEvent(event) {
    const resolved = this.demoRepo.resolveProfileId(event.profileId);
    if (!this.demoRepo.eventsByProfile[resolved]) {
      this.demoRepo.eventsByProfile[resolved] = [];
    }
    const stored = { ...clone(event), profileId: resolved };
    this.demoRepo.eventsByProfile[resolved].unshift(stored);
    return stored;
  }
}
