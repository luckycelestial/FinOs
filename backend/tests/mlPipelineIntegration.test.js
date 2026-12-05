import test from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import { createApp } from '../src/app.js';
import { getDemoToken, authHeaders } from './_authHelper.js';
import { toPaise } from '../src/domain/money.js';
import {
  categorizeTransaction,
  trainTextAmountModel,
  UNCATEGORIZED_CATEGORY
} from '../src/domain/categorizationEngine.js';
import { normalizeTransaction } from '../src/domain/transactionService.js';
import { generateFinancialForecast } from '../src/domain/forecastEngine.js';
import { detectTransactionAnomalies } from '../src/domain/anomalyEngine.js';

test('Stage 2 categorizer order: own-account transfer -> rules -> text+amount model -> Uncategorized threshold', () => {
  // 1. Own-account transfer wins first
  const own = categorizeTransaction({
    merchant: { name: 'Own Account Savings Vault', upiId: 'roundup.vault@mockbank' },
    amountPaise: toPaise(500),
    txnType: 'debit'
  });
  assert.equal(own.stage, 'own_account_transfer');
  assert.equal(own.entityType, 'internal_transfer');
  assert.equal(own.reasonCode, 'rule_own_account_transfer');

  // 2. Deterministic rule match returns ruleId
  const ruleHit = categorizeTransaction({
    merchant: { name: 'Green Valley Grocery Mart', upiId: 'green@mock' },
    amountPaise: toPaise(420),
    learnedRules: {}
  });
  assert.equal(ruleHit.stage, 'deterministic_rule');
  assert.equal(ruleHit.category, 'Groceries');
  assert.match(ruleHit.reasonCode, /^rule_/);

  // 3. Rule miss goes to Text+Amount model fallback with top 2 features
  const modelHit = categorizeTransaction({
    merchant: { name: 'Zomato Biryani House', upiId: 'orders@zomato' },
    amountPaise: toPaise(280),
    learnedRules: {}
  });
  assert.equal(modelHit.stage, 'text_amount_model');
  assert.equal(modelHit.category, 'Food');
  assert.equal(modelHit.topFeatures.length, 2);
  assert.ok(modelHit.confidence >= 0.65);

  // 4. Below confidence threshold returns Uncategorized & asks user
  const lowConf = categorizeTransaction({
    merchant: { name: 'Xyz Random Enterprises', upiId: 'random99@okaxis' },
    amountPaise: toPaise(1350),
    learnedRules: {}
  });
  assert.equal(lowConf.category, UNCATEGORIZED_CATEGORY);
  assert.equal(lowConf.needsUserInput, true);

  // 5. User feedback retrains text+amount model for similar unseen merchants
  const retrained = trainTextAmountModel([
    {
      category: 'Inventory',
      entityType: 'business',
      merchant: { name: 'Ganesh Carton Traders', upiId: 'ganeshcarton@okicici' },
      amountPaise: toPaise(4500),
      weight: 6
    }
  ]);
  const afterFeedback = categorizeTransaction({
    merchant: { name: 'Ganesh Packaging Hub', upiId: 'ganeshhub@okicici' },
    amountPaise: toPaise(4200),
    feedbackModel: retrained
  });
  assert.equal(afterFeedback.category, 'Inventory');
});

test('Forecast P10 shortfall triggers on safety buffer & anomaly engine flags spend above P95 band', () => {
  const startMs = Date.parse('2026-06-01T10:00:00Z');
  const txns = [];
  // 7 weeks of calm ~₹400/wk Food spend + 1 huge spike in week 8 (current week)
  for (let w = 0; w < 7; w++) {
    txns.push(
      normalizeTransaction(
        {
          txnId: `TXN-WK-${w}`,
          type: 'debit',
          status: 'successful',
          amountPaise: toPaise(380 + (w % 3) * 20),
          category: 'Food',
          entityId: 'personal',
          timestamp: new Date(startMs + w * 7 * 86_400_000).toISOString(),
          merchant: { name: 'Campus Cafeteria Mock', upiId: 'cafeteria@mockupi' }
        },
        { profileId: 'student_hostel' }
      )
    );
  }
  // Week 8: sudden ₹3,200 Food spend -> far above empirical P95 band
  txns.push(
    normalizeTransaction(
      {
        txnId: 'TXN-WK-SPIKE',
        type: 'debit',
        status: 'successful',
        amountPaise: toPaise(3200),
        category: 'Food',
        entityId: 'personal',
        timestamp: new Date(startMs + 7 * 7 * 86_400_000).toISOString(),
        merchant: { name: 'Campus Cafeteria Mock', upiId: 'cafeteria@mockupi' }
      },
      { profileId: 'student_hostel' }
    )
  );

  const profile = {
    profileId: 'student_hostel',
    identity: { persona: 'student', ageGroup: 'above_18', controlMode: 'own_controlled' }
  };
  const snapshot = {
    balancePaise: toPaise(900),
    transactions: txns,
    modules: {}
  };

  const forecast = generateFinancialForecast({
    profile,
    financialSnapshot: snapshot,
    safetyBufferPaise: toPaise(500),
    now: new Date(startMs + 7 * 7 * 86_400_000 + 3600_000)
  });

  assert.ok(forecast.p10ShortfallDate, 'Expected P10 cash trajectory to cross ₹500 safety buffer');
  assert.ok(forecast.categoryBands.Food.currentWeekP95ThresholdPaise < toPaise(3200));

  const anomalies = detectTransactionAnomalies({
    transactions: txns,
    profileId: 'student_hostel',
    forecast,
    now: new Date(startMs + 7 * 7 * 86_400_000 + 3600_000)
  });

  const p95Alert = anomalies.alerts.find(
    (a) => a.classification === 'unusual_activity' && a.supportingData?.source === 'forecast_quantile_band'
  );
  assert.ok(p95Alert, 'Expected anomaly engine to raise unusual_activity from shared P95 forecast band');
});

test('Immutable ledger + linked category decision + weekly aggregate rebuild + end-to-end feedback HTTP flow', async () => {
  const { app, profileRepo } = createApp();
  const server = http.createServer(app);
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  const { port } = server.address();
  const baseUrl = `http://127.0.0.1:${port}/api/v1`;

  try {
    const tokHostel = await getDemoToken(baseUrl, 'student_hostel');

    // 1. Record an unknown-merchant transaction via POST /transactions -> auto-categorized as Uncategorized
    const createRes = await fetch(`${baseUrl}/transactions/student_hostel`, {
      method: 'POST',
      headers: authHeaders(tokHostel, { 'Content-Type': 'application/json' }),
      body: JSON.stringify({
        txnId: 'TXN-IMMUT-1',
        type: 'debit',
        amountPaise: toPaise(350),
        category: 'General',
        merchant: { name: 'Mystery Night Kiosk', upiId: 'nightkiosk@okaxis' }
      })
    });
    assert.equal(createRes.status, 201);
    const createdBody = await createRes.json();
    assert.equal(createdBody.transaction.category, UNCATEGORIZED_CATEGORY);

    // Inspect raw ledger entry directly inside repo -> raw category stays 'Uncategorized' forever
    const rawStoredBefore = profileRepo.profiles.student_hostel.financialSnapshot.transactions.find(
      (t) => t.txnId === 'TXN-IMMUT-1'
    );
    assert.equal(rawStoredBefore.category, UNCATEGORIZED_CATEGORY);

    // 2. Correct category through EXISTING feedback endpoint POST /transactions/learn
    const learnRes = await fetch(`${baseUrl}/transactions/learn`, {
      method: 'POST',
      headers: authHeaders(tokHostel, { 'Content-Type': 'application/json' }),
      body: JSON.stringify({
        profileId: 'student_hostel',
        txnId: 'TXN-IMMUT-1',
        merchantKey: 'nightkiosk@okaxis',
        merchantName: 'Mystery Night Kiosk',
        amountPaise: toPaise(350),
        category: 'Food',
        entityType: 'personal'
      })
    });
    assert.equal(learnRes.status, 200);

    // 3. Raw ledger row is STILL immutable ('Uncategorized'), while effective view + decision audit say 'Food' & 'learned from your correction'
    const rawStoredAfter = profileRepo.profiles.student_hostel.financialSnapshot.transactions.find(
      (t) => t.txnId === 'TXN-IMMUT-1'
    );
    assert.equal(rawStoredAfter.category, UNCATEGORIZED_CATEGORY);

    const txnRes = await fetch(`${baseUrl}/transactions/student_hostel/TXN-IMMUT-1`, { headers: authHeaders(tokHostel) });
    const txnBody = await txnRes.json();
    assert.equal(txnBody.transaction.category, 'Food');
    assert.equal(txnBody.transaction.categoryDecision.reasonDetail, 'learned from your correction');

    // 4. Future categorization for this merchant now predicts 'Food' cleanly
    const catRes = await fetch(`${baseUrl}/transactions/categorize`, {
      method: 'POST',
      headers: authHeaders(tokHostel, { 'Content-Type': 'application/json' }),
      body: JSON.stringify({
        profileId: 'student_hostel',
        merchant: { name: 'Mystery Night Kiosk', upiId: 'nightkiosk@okaxis' },
        amountPaise: toPaise(390)
      })
    });
    const catBody = await catRes.json();
    assert.equal(catBody.categorization.category, 'Food');
    assert.equal(catBody.categorization.reason, 'learned from your correction');

    // 5. Weekly aggregates reflect rebuilt corrected state view ('Food' includes the ₹350 corrected txn)
    const aggRes = await fetch(`${baseUrl}/aggregates/student_hostel`, { headers: authHeaders(tokHostel) });
    const aggBody = await aggRes.json();
    assert.ok(Array.isArray(aggBody.weekly.rows));
    assert.ok(aggBody.weekly.rows.some((r) => r.category === 'Food' && r.totalDebitPaise >= toPaise(350)));
  } finally {
    await new Promise((resolve) => server.close(resolve));
  }
});
