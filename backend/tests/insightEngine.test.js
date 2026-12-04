import test from 'node:test';
import assert from 'node:assert/strict';
import { InMemoryDemoRepository } from '../src/repositories/demoDataRepository.js';
import { buildFinancialContext } from '../src/domain/contextEngine.js';
import { generateFinancialInsights } from '../src/domain/insightEngine.js';
import { toPaise } from '../src/domain/money.js';

test('Dynamic insights reflect real profile data across personas', async () => {
  const repo = new InMemoryDemoRepository();

  const biz = await repo.getProfileById('business');
  const bizCtx = buildFinancialContext({
    profile: biz,
    financialSnapshot: biz.financialSnapshot,
    events: []
  });
  const bizInsights = generateFinancialInsights(bizCtx);
  assert.ok(bizInsights.some((i) => i.type === 'business_receivables'));
  assert.ok(bizInsights.some((i) => i.type === 'cash_flow_shortage' && i.severity === 'warning'));

  const pro = await repo.getProfileById('professional');
  const proCtx = buildFinancialContext({
    profile: pro,
    financialSnapshot: pro.financialSnapshot,
    events: []
  });
  const proInsights = generateFinancialInsights(proCtx);
  assert.ok(proInsights.some((i) => i.type === 'upcoming_bills' && i.metric === '3d'));
});

test('Insufficient data triggers explicit insufficient_data insight instead of fabrication', async () => {
  const repo = new InMemoryDemoRepository();
  const student = await repo.getProfileById('student_hostel');

  const emptyCtx = buildFinancialContext({
    profile: student,
    financialSnapshot: {
      balancePaise: toPaise(0),
      transactions: [],
      modules: {}
    },
    events: []
  });

  const insights = generateFinancialInsights(emptyCtx);
  assert.equal(insights.length, 1);
  assert.equal(insights[0].type, 'insufficient_data');
  assert.match(insights[0].message, /cannot yet be generated/i);
});
