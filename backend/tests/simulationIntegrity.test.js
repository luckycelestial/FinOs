import test from 'node:test';
import assert from 'node:assert/strict';
import { toPaise, fromPaise, subtractPaise } from '../src/domain/money.js';
import { buildFinancialContext } from '../src/domain/contextEngine.js';
import { InMemoryDemoRepository } from '../src/repositories/demoDataRepository.js';

test('Integer paise math rejects insufficient funds instead of clamping to zero', () => {
  const balancePaise = toPaise(500);
  const debitPaise = toPaise(750);

  assert.throws(() => subtractPaise(balancePaise, debitPaise), /insufficient/i);
  assert.equal(fromPaise(subtractPaise(balancePaise, toPaise(199.95))), 300.05);
});

test('Pending and failed payments are excluded from completed expense totals', async () => {
  const repo = new InMemoryDemoRepository();
  const profile = await repo.getProfileById('student_hostel');

  const ctx = buildFinancialContext({
    profile,
    financialSnapshot: {
      balancePaise: toPaise(2000),
      transactions: [
        { txnId: 't1', amountPaise: toPaise(200), type: 'debit', status: 'completed', category: 'Food' },
        { txnId: 't2', amountPaise: toPaise(900), type: 'debit', status: 'pending', category: 'Travel' },
        { txnId: 't3', amountPaise: toPaise(1500), type: 'debit', status: 'failed', category: 'Travel' }
      ],
      modules: profile.financialSnapshot.modules
    },
    events: []
  });

  assert.equal(ctx.behaviour.totalCompletedDebits, 1);
  assert.equal(ctx.behaviour.totalDiscretionarySpendPaise, toPaise(200));
  assert.equal(ctx.behaviour.categoryStats.travel, undefined);
});
