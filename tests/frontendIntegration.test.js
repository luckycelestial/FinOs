import test from 'node:test';
import assert from 'node:assert/strict';
import {
  PERSONA_ORDER,
  PERSONA_CONFIGS,
  STUDENT_DEMO_PROFILES
} from '../src/config/personaEngine.js';
import { FEATURE_REGISTRY } from '../backend/src/domain/featureRegistry.js';
import { toPaise, fromPaise, subtractPaise } from '../src/utils/money.js';
import {
  normalizeClientTransaction,
  queryClientTransactions,
  exportClientCsv,
  generateSimulatedReceiptText
} from '../src/utils/transactionModel.js';

test('Frontend transaction model normalizes legacy items, summarizes accurately, and neutralizes CSV formulas', () => {
  const txns = [
    normalizeClientTransaction(
      {
        txnId: 'T1',
        amount: 250,
        type: 'debit',
        status: 'completed',
        paymentSource: 'google_pay',
        category: 'Food',
        note: '=HYPERLINK("http://evil")',
        timestamp: 'Today, 01:15 PM',
        merchant: { name: 'Campus Cafeteria', upiId: 'caf@mock' }
      },
      'student_hostel'
    ),
    normalizeClientTransaction(
      {
        txnId: 'T2',
        amount: 199,
        type: 'debit',
        status: 'pending',
        paymentSource: 'phonepe',
        category: 'Subscription',
        merchant: { name: 'Wi-Fi', upiId: 'wifi@mock' }
      },
      'student_hostel'
    )
  ];

  assert.equal(txns[0].status, 'successful');
  assert.equal(txns[0].bankAccountId, 'bank_state_4321');
  assert.equal(txns[1].bankAccountId, 'bank_state_4321');

  const res = queryClientTransactions(txns, { paymentSource: 'google_pay' });
  assert.equal(res.items.length, 1);
  assert.equal(res.summary.totalExpensesPaise, 25000);

  const csv = exportClientCsv(res.items);
  assert.ok(csv.includes('"\'=HYPERLINK(""http://evil"")"'));

  const receipt = generateSimulatedReceiptText(txns[0]);
  assert.match(receipt, /FINOS SIMULATED PAYMENT RECEIPT/);
});

test('Every quick action and module ID in personaEngine.js is registered in backend FEATURE_REGISTRY', () => {
  const registeredQuickIds = new Set(FEATURE_REGISTRY.map((f) => f.quickActionId).filter(Boolean));
  const registeredModuleIds = new Set(FEATURE_REGISTRY.map((f) => f.moduleId).filter(Boolean));

  for (const id of PERSONA_ORDER) {
    const cfg = PERSONA_CONFIGS[id];
    for (const qa of cfg.quickActions) {
      assert.ok(
        registeredQuickIds.has(qa.id),
        `QuickAction "${qa.id}" in persona "${id}" missing from FEATURE_REGISTRY`
      );
    }
    for (const mod of cfg.modules) {
      assert.ok(
        registeredModuleIds.has(mod.id),
        `Module "${mod.id}" in persona "${id}" missing from FEATURE_REGISTRY`
      );
    }
  }
});

test('Teenager and Parent share consistent approval request IDs', () => {
  const teenReqs = PERSONA_CONFIGS.teenager.modules.find((m) => m.id === 'parental_approvals').data.requests;
  const parentReqs = PERSONA_CONFIGS.parent.modules.find((m) => m.id === 'child_approvals').data.requests;

  assert.equal(teenReqs[0].id, 'req_art');
  assert.equal(parentReqs[0].id, 'req_art');
});

test('Student A and Student B demo profiles are isolated with distinct balances and overrides', () => {
  const a = STUDENT_DEMO_PROFILES.student_hostel;
  const b = STUDENT_DEMO_PROFILES.student_dayscholar;

  assert.notEqual(a.profileId, b.profileId);
  assert.notEqual(a.initialBalance, b.initialBalance);
  assert.ok(a.moduleOverrides.foodBudget.baseSpent > b.moduleOverrides.foodBudget.baseSpent);
  assert.ok(b.moduleOverrides.travelPass.travelSpent > a.moduleOverrides.travelPass.travelSpent);
});

test('Frontend integer paise helper rejects insufficient funds cleanly', () => {
  const bal = toPaise(100);
  assert.throws(() => subtractPaise(bal, toPaise(150)), /insufficient/i);
  assert.equal(fromPaise(subtractPaise(bal, toPaise(25.5))), 74.5);
});
