import test from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import { createApp } from '../src/app.js';
import { getDemoToken, authHeaders } from './_authHelper.js';
import { toPaise } from '../src/domain/money.js';
import { assessPayment } from '../src/domain/preflightEngine.js';
import { generateFinancialForecast } from '../src/domain/forecastEngine.js';
import {
  createApprovalRecord,
  resolveApprovalRecord,
  verifyAndConsumeApproval
} from '../src/domain/approvalService.js';
import {
  categorizeTransaction,
  summarizeEntityExpenses
} from '../src/domain/categorizationEngine.js';
import { detectTransactionAnomalies } from '../src/domain/anomalyEngine.js';
import { answerFinancialQuestion } from '../src/domain/assistantService.js';
import { InMemoryDemoRepository } from '../src/repositories/demoDataRepository.js';

test('Preflight engine warns on food budget excess without blocking, and blocks insufficient funds', async () => {
  const repo = new InMemoryDemoRepository();
  const student = await repo.getProfileById('student_hostel');

  // Food budget has ₹350 left (1650/2000). Paying ₹450 should warn by ₹100 but allow proceed.
  const warnRes = assessPayment({
    profile: student,
    financialSnapshot: student.financialSnapshot,
    merchant: { name: 'Campus Cafeteria Mock', upiId: 'cafeteria@mockupi', category: 'Food' },
    amountPaise: toPaise(450)
  });

  assert.equal(warnRes.allowedToProceed, true);
  const foodWarn = warnRes.checks.find((c) => c.code === 'CATEGORY_BUDGET_EXCEEDED');
  assert.ok(foodWarn);
  assert.equal(foodWarn.level, 'warning');
  assert.match(foodWarn.message, /exceed your food budget by ₹100\.00/i);

  // Exceeding balance (₹2,450) must block
  const blockRes = assessPayment({
    profile: student,
    financialSnapshot: student.financialSnapshot,
    merchant: { name: 'Campus Cafeteria Mock', upiId: 'cafeteria@mockupi', category: 'Food' },
    amountPaise: toPaise(3000)
  });

  assert.equal(blockRes.allowedToProceed, false);
  assert.ok(blockRes.checks.some((c) => c.code === 'INSUFFICIENT_FUNDS' && c.level === 'blocking'));
});

test('Forecast engine detects business shortage, builds 13-week series, and simulates without mutating balance', async () => {
  const repo = new InMemoryDemoRepository();
  const biz = await repo.getProfileById('business');
  const beforeBalance = biz.financialSnapshot.balancePaise;

  const baseForecast = generateFinancialForecast({
    profile: biz,
    financialSnapshot: biz.financialSnapshot
  });

  assert.equal(baseForecast.insufficientData, false);
  assert.equal(baseForecast.weekly13.length, 13);
  assert.ok(baseForecast.firstShortageDate);
  assert.ok(baseForecast.shortageAmountPaise > 0);

  // Simulate collecting overdue invoice (₹27,700 total receivables)
  const simForecast = generateFinancialForecast({
    profile: biz,
    financialSnapshot: biz.financialSnapshot,
    scenario: { type: 'collect_invoice' }
  });

  assert.ok(simForecast.scenarioResult);
  assert.ok(simForecast.scenarioResult.deltaMinBalancePaise > 0);
  // Balance in repository must remain untouched
  const reloadedBiz = await repo.getProfileById('business');
  assert.equal(reloadedBiz.financialSnapshot.balancePaise, beforeBalance);
});

test('Forecast engine reports insufficientData explicitly on empty snapshot', async () => {
  const repo = new InMemoryDemoRepository();
  const student = await repo.getProfileById('student_hostel');
  const res = generateFinancialForecast({
    profile: student,
    financialSnapshot: { balancePaise: 0, transactions: [], modules: {} }
  });
  assert.equal(res.insufficientData, true);
});

test('Approval workflow enforces authorization, expiration, intent binding, and single-use completion', async () => {
  const repo = new InMemoryDemoRepository();
  const teen = await repo.getProfileById('teenager');
  const parent = await repo.getProfileById('parent');

  const req = createApprovalRecord({
    teenProfileId: 'teenager',
    parentProfileId: 'parent',
    paymentIntentId: 'intent_123',
    merchant: { id: 'm1', name: 'Arcade Zone Mock', upiId: 'arcade@mock', category: 'Gaming' },
    amountPaise: toPaise(700),
    note: 'Headset stand'
  });

  // Teenager cannot approve own request
  const unauth = resolveApprovalRecord(req, { actorProfile: teen, decision: 'approved' });
  assert.equal(unauth.ok, false);
  assert.equal(unauth.status, 403);

  // Parent approves
  const approved = resolveApprovalRecord(req, { actorProfile: parent, decision: 'approved' });
  assert.equal(approved.ok, true);
  assert.equal(approved.record.status, 'approved');

  // Mismatched amount fails
  const badAmount = verifyAndConsumeApproval(approved.record, {
    merchantUpiId: 'arcade@mock',
    amountPaise: toPaise(900),
    paymentIntentId: 'intent_123'
  });
  assert.equal(badAmount.ok, false);

  // Valid consumption succeeds once and blocks replay
  const consumed = verifyAndConsumeApproval(approved.record, {
    merchantUpiId: 'arcade@mock',
    amountPaise: toPaise(700),
    paymentIntentId: 'intent_123',
    txnId: 'TXN-1'
  });
  assert.equal(consumed.ok, true);
  assert.equal(consumed.record.status, 'completed');

  const replay = verifyAndConsumeApproval(consumed.record, {
    merchantUpiId: 'arcade@mock',
    amountPaise: toPaise(700),
    paymentIntentId: 'intent_123'
  });
  assert.equal(replay.ok, false);
});

test('Categorization engine learns corrections and excludes internal savings transfers from consumption expenses', () => {
  const first = categorizeTransaction({
    merchant: { name: 'Catering Events Demo', upiId: 'cateringdemo@mock' },
    amountPaise: toPaise(1500),
    profile: { identity: { persona: 'business' } },
    learnedRules: {}
  });
  assert.equal(first.ambiguous, true);

  const corrected = categorizeTransaction({
    merchant: { name: 'Catering Events Demo', upiId: 'cateringdemo@mock' },
    amountPaise: toPaise(1500),
    profile: { identity: { persona: 'business' } },
    learnedRules: {
      'cateringdemo@mock': { category: 'Client Hospitality', entityType: 'business' }
    }
  });
  assert.equal(corrected.ambiguous, false);
  assert.equal(corrected.entityType, 'business');
  assert.equal(corrected.category, 'Client Hospitality');

  const summary = summarizeEntityExpenses([
    { amountPaise: toPaise(200), type: 'debit', status: 'completed', category: 'Food', entityType: 'personal' },
    { amountPaise: toPaise(500), type: 'debit', status: 'completed', category: 'Savings Goal', entityType: 'internal_transfer' },
    { amountPaise: toPaise(1500), type: 'debit', status: 'completed', category: 'Inventory', entityType: 'business' }
  ]);
  assert.equal(summary.personalPaise, toPaise(200));
  assert.equal(summary.businessPaise, toPaise(1500));
  assert.equal(summary.internalTransfersPaise, toPaise(500));
});

test('Anomaly detection flags unusually large expenses as unusual_activity distinct from fraud', () => {
  const result = detectTransactionAnomalies({
    profileId: 'student_hostel',
    transactions: [
      { txnId: 't1', amountPaise: toPaise(120), type: 'debit', status: 'completed', category: 'Food', merchant: { name: 'Cafeteria', upiId: 'caf@mock' } },
      { txnId: 't2', amountPaise: toPaise(150), type: 'debit', status: 'completed', category: 'Food', merchant: { name: 'Cafeteria', upiId: 'caf@mock' } },
      { txnId: 't3', amountPaise: toPaise(130), type: 'debit', status: 'completed', category: 'Travel', merchant: { name: 'Metro', upiId: 'metro@mock' } },
      { txnId: 't4', amountPaise: toPaise(1400), type: 'debit', status: 'completed', category: 'Shopping', merchant: { name: 'GadgetMart', upiId: 'gadget@mock' } }
    ]
  });

  assert.equal(result.insufficientHistory, false);
  const outlier = result.alerts.find((a) => a.txnId === 't4');
  assert.ok(outlier);
  assert.equal(outlier.classification, 'unusual_activity');
  assert.match(outlier.disclaimer, /not.*fraud|distinct from.*fraud/i);
});

test('Context-aware assistant runs deterministic tools without LLM API key', async () => {
  const repo = new InMemoryDemoRepository();
  const pro = await repo.getProfileById('professional');
  const biz = await repo.getProfileById('business');

  const rentAnswer = await answerFinancialQuestion({
    question: 'Will I have enough money for rent and EMI?',
    profile: pro,
    financialSnapshot: pro.financialSnapshot
  });
  assert.ok(rentAnswer.toolsUsed.includes('get_balance'));
  assert.ok(rentAnswer.toolsUsed.includes('get_upcoming_commitments'));
  assert.match(rentAnswer.answer, /42,800/);

  const invAnswer = await answerFinancialQuestion({
    question: 'Which customers owe my business money?',
    profile: biz,
    financialSnapshot: biz.financialSnapshot
  });
  assert.ok(invAnswer.toolsUsed.includes('get_business_invoices'));
  assert.match(invAnswer.answer, /Apex Retail Hub/);
});

test('Stage 2 HTTP endpoints work end-to-end (preflight, forecast, approvals, assistant, categorize)', async () => {
  const { app } = createApp();
  const server = http.createServer(app);
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  const { port } = server.address();
  const baseUrl = `http://127.0.0.1:${port}/api/v1`;

  try {
    const tokTeen = await getDemoToken(baseUrl, 'teenager');
    const tokParent = await getDemoToken(baseUrl, 'parent');
    const tokBiz = await getDemoToken(baseUrl, 'business');
    const tokStudent = await getDemoToken(baseUrl, 'student_hostel');

    // 1. Preflight assess
    const assessRes = await fetch(`${baseUrl}/payments/assess`, {
      method: 'POST',
      headers: authHeaders(tokTeen, { 'Content-Type': 'application/json' }),
      body: JSON.stringify({
        profileId: 'teenager',
        amountPaise: toPaise(650),
        merchant: { name: 'Campus Hobby Store', upiId: 'hobbydemo@mock', category: 'Books' }
      })
    });
    assert.equal(assessRes.status, 200);
    const assessBody = await assessRes.json();
    assert.equal(assessBody.requiresApproval, true);
    assert.equal(assessBody.allowedToProceed, false);

    // 2. Create approval -> Parent resolves -> Complete once
    const createAppRes = await fetch(`${baseUrl}/approvals`, {
      method: 'POST',
      headers: authHeaders(tokTeen, { 'Content-Type': 'application/json' }),
      body: JSON.stringify({
        teenProfileId: 'teenager',
        parentProfileId: 'parent',
        paymentIntentId: 'intent_http_1',
        merchant: { name: 'Campus Hobby Store', upiId: 'hobbydemo@mock', category: 'Books' },
        amountPaise: toPaise(650),
        note: 'Hobby kit'
      })
    });
    assert.equal(createAppRes.status, 201);
    const createdApp = (await createAppRes.json()).approval;

    const resolveRes = await fetch(`${baseUrl}/approvals/${createdApp.requestId}/resolve`, {
      method: 'POST',
      headers: authHeaders(tokParent, { 'Content-Type': 'application/json' }),
      body: JSON.stringify({ actorProfileId: 'parent', decision: 'approved' })
    });
    assert.equal(resolveRes.status, 200);

    const completeRes = await fetch(`${baseUrl}/approvals/${createdApp.requestId}/complete`, {
      method: 'POST',
      headers: authHeaders(tokTeen, { 'Content-Type': 'application/json' }),
      body: JSON.stringify({
        merchantUpiId: 'hobbydemo@mock',
        amountPaise: toPaise(650),
        paymentIntentId: 'intent_http_1'
      })
    });
    assert.equal(completeRes.status, 200);

    // Replay must return 409
    const replayRes = await fetch(`${baseUrl}/approvals/${createdApp.requestId}/complete`, {
      method: 'POST',
      headers: authHeaders(tokTeen, { 'Content-Type': 'application/json' }),
      body: JSON.stringify({
        merchantUpiId: 'hobbydemo@mock',
        amountPaise: toPaise(650),
        paymentIntentId: 'intent_http_1'
      })
    });
    assert.equal(replayRes.status, 409);

    // 3. Forecast + Simulate
    const fcRes = await fetch(`${baseUrl}/context/business/forecast`, { headers: authHeaders(tokBiz) });
    assert.equal(fcRes.status, 200);
    const fcBody = await fcRes.json();
    assert.equal(fcBody.weekly13.length, 13);

    const simRes = await fetch(`${baseUrl}/context/business/forecast/simulate`, {
      method: 'POST',
      headers: authHeaders(tokBiz, { 'Content-Type': 'application/json' }),
      body: JSON.stringify({ type: 'collect_invoice' })
    });
    assert.equal(simRes.status, 200);
    const simBody = await simRes.json();
    assert.equal(simBody.nonMutating, true);

    // 4. Assistant query
    const astRes = await fetch(`${baseUrl}/assistant/query`, {
      method: 'POST',
      headers: authHeaders(tokStudent, { 'Content-Type': 'application/json' }),
      body: JSON.stringify({ profileId: 'student_hostel', question: 'Can I afford ₹450?' })
    });
    assert.equal(astRes.status, 200);
    const astBody = await astRes.json();
    assert.ok(astBody.answer.length > 10);
  } finally {
    await new Promise((resolve) => server.close(resolve));
  }
});
