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
import {
  parseUpiQrPayload,
  buildUpiDeepLink
} from '../src/utils/upiParser.js';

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

test('App and ProfilePage render non-empty markup across all standalone PWA routes', async () => {
  const { createServer } = await import('vite');
  const React = (await import('react')).default;
  const { renderToString } = await import('react-dom/server');

  const server = await createServer({ server: { middlewareMode: true }, appType: 'custom' });
  try {
    globalThis.localStorage = { getItem: () => null, setItem: () => {} };
    globalThis.window = { location: { pathname: '/' }, addEventListener: () => {} };
    const appMod = await server.ssrLoadModule('/src/App.jsx');
    const profileMod = await server.ssrLoadModule('/src/components/ProfilePage.jsx');
    const { getPersonaConfig } = await server.ssrLoadModule('/src/config/personaEngine.js');

    for (const routePath of ['/', '/teen', '/student', '/pro', '/parent', '/business']) {
      globalThis.window.location.pathname = routePath;
      const html = renderToString(React.createElement(appMod.default));
      assert.ok(html.length > 1000, `Expected non-empty SSR render for ${routePath}`);
    }

    for (const pid of ['teenager', 'student', 'professional', 'parent', 'business']) {
      const cfg = getPersonaConfig(pid);
      const html = renderToString(
        React.createElement(profileMod.ProfilePage, {
          profileId: pid === 'student' ? 'student_hostel' : pid,
          routeSlug: pid,
          personaConfig: cfg,
          backendProfile: null,
          pinnedFeatures: []
        })
      );
      assert.ok(html.includes('Account Age'), `Expected ProfilePage to render for ${pid}`);
      assert.ok(
        !html.includes('Switched to') && !html.includes('Choose whether spending'),
        `ProfilePage for ${pid} must not allow changing age tier`
      );
    }
  } finally {
    await server.close();
  }
});

test('UPI QR parser and deep-link builder handle real & mock VPAs safely', () => {
  const realMerchant = parseUpiQrPayload(
    'upi://pay?pa=cafe.roast@okicici&pn=Roast%20Cafe&am=180.50&cu=INR&tn=Coffee&mc=5812'
  );
  assert.equal(realMerchant.ok, true);
  assert.equal(realMerchant.merchant.upiId, 'cafe.roast@okicici');
  assert.equal(realMerchant.merchant.name, 'Roast Cafe');
  assert.equal(realMerchant.merchant.defaultAmount, 180.5);
  assert.equal(realMerchant.merchant.category, 'Food');
  assert.equal(realMerchant.merchant.isExternalRealUpi, true);

  const plainVpa = parseUpiQrPayload('friend@okaxis');
  assert.equal(plainVpa.ok, true);
  assert.equal(plainVpa.merchant.isExternalRealUpi, true);

  const mockVpa = parseUpiQrPayload('upi://pay?pa=canteen@mock&pn=Campus%20Canteen&cu=INR');
  assert.equal(mockVpa.ok, true);
  assert.equal(mockVpa.merchant.isExternalRealUpi, false);

  const badUrl = parseUpiQrPayload('https://example.com/phishing');
  assert.equal(badUrl.ok, false);

  const deepLink = buildUpiDeepLink({
    upiId: 'cafe.roast@okicici',
    name: 'Roast Cafe',
    amount: 180.5,
    note: 'Coffee',
    txnRef: 'UTR12345'
  });
  assert.ok(deepLink.startsWith('upi://pay?'));
  assert.ok(deepLink.includes('pa=cafe.roast%40okicici'));
  assert.ok(deepLink.includes('am=180.50'));
  assert.ok(deepLink.includes('cu=INR'));
});
