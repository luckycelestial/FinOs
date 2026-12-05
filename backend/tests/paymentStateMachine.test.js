/**
 * Unit tests for Pure Payment State Machine, Balance Derivation, and Out-of-Order Delivery
 *
 * Guarantees:
 * 1. Exhaustively verifies all valid and invalid state transitions across PENDING/SUCCESS/FAILED/REFUNDED.
 * 2. Verifies duplicate and out-of-order deliveries remain stored in inbox without corrupting payment_states or ledger.
 * 3. Verifies derived balance and credit/debit views count ONLY payments in state 'SUCCESS'.
 */

import test from 'node:test';
import assert from 'node:assert/strict';
import {
  PAYMENT_STATES,
  normalizePaymentState,
  isValidPaymentState,
  canTransitionPaymentState,
  applyPaymentTransition,
  countsTowardBalance,
  deriveBalanceAndViews
} from '../src/reliability/paymentStateMachine.js';
import { InMemoryDemoRepository } from '../src/repositories/demoDataRepository.js';

test('Pure state machine enforces every allowed and disallowed transition matrix', () => {
  const fromStates = [
    null,
    PAYMENT_STATES.PENDING,
    PAYMENT_STATES.SUCCESS,
    PAYMENT_STATES.FAILED,
    PAYMENT_STATES.REFUNDED
  ];
  const toStates = [
    PAYMENT_STATES.PENDING,
    PAYMENT_STATES.SUCCESS,
    PAYMENT_STATES.FAILED,
    PAYMENT_STATES.REFUNDED
  ];

  const expectedAllowed = new Set([
    'null->PENDING',
    'null->SUCCESS',
    'null->FAILED',
    'PENDING->SUCCESS',
    'PENDING->FAILED',
    'SUCCESS->REFUNDED'
  ]);

  for (const from of fromStates) {
    for (const to of toStates) {
      const key = `${from ?? 'null'}->${to}`;
      const expected = expectedAllowed.has(key);
      assert.equal(canTransitionPaymentState(from, to), expected, `Transition ${key}`);

      const res = applyPaymentTransition(from, to);
      assert.equal(res.allowed, expected, `applyPaymentTransition(${key}).allowed`);
      assert.equal(res.status, expected ? 'applied' : 'ignored_stale', `status for ${key}`);
      assert.equal(res.nextState, expected ? to : from, `nextState for ${key}`);
    }
  }

  // Invalid / unknown targets never transition
  for (const bad of ['', null, undefined, 'CANCELLED', 'REVERSED', 'UNKNOWN']) {
    assert.equal(canTransitionPaymentState(PAYMENT_STATES.PENDING, bad), false);
    const res = applyPaymentTransition(PAYMENT_STATES.PENDING, bad);
    assert.equal(res.allowed, false);
    assert.equal(res.status, 'ignored_stale');
    assert.equal(res.nextState, PAYMENT_STATES.PENDING);
  }

  assert.equal(normalizePaymentState('  success '), 'SUCCESS');
  assert.equal(normalizePaymentState('NONE'), null);
  assert.equal(isValidPaymentState('SUCCESS'), true);
  assert.equal(isValidPaymentState('BOGUS'), false);
});

test('Balances and derived views count ONLY SUCCESS transactions', () => {
  assert.equal(countsTowardBalance('SUCCESS'), true);
  assert.equal(countsTowardBalance('PENDING'), false);
  assert.equal(countsTowardBalance('FAILED'), false);
  assert.equal(countsTowardBalance('REFUNDED'), false);

  const view = deriveBalanceAndViews(
    [
      { txnRef: 't1', state: 'SUCCESS', type: 'credit', amountPaise: 50_000 },
      { txnRef: 't2', state: 'SUCCESS', type: 'debit', amountPaise: 12_000 },
      { txnRef: 't3', state: 'PENDING', type: 'debit', amountPaise: 99_000 },
      { txnRef: 't4', state: 'FAILED', type: 'debit', amountPaise: 45_000 },
      { txnRef: 't5', state: 'REFUNDED', type: 'debit', amountPaise: 30_000 }
    ],
    100_000
  );

  assert.equal(view.totalCreditsPaise, 50_000);
  assert.equal(view.totalDebitsPaise, 12_000);
  assert.equal(view.netDeltaPaise, 38_000);
  assert.equal(view.derivedBalancePaise, 138_000);
  assert.deepEqual(view.counts, {
    PENDING: 1,
    SUCCESS: 2,
    FAILED: 1,
    REFUNDED: 1
  });
});

test('Out-of-order and duplicate webhook ingestion preserves inbox, state machine, ledger, and derived views', async (t) => {
  const prevFlag = process.env.ENABLE_INGESTION;
  t.after(() => {
    if (prevFlag === undefined) delete process.env.ENABLE_INGESTION;
    else process.env.ENABLE_INGESTION = prevFlag;
  });

  const repo = new InMemoryDemoRepository();
  delete process.env.ENABLE_INGESTION;
  await assert.rejects(() => repo.ingestEvent({ source: 'gw', eventId: 'e0', targetState: 'PENDING' }), /disabled/i);

  process.env.ENABLE_INGESTION = 'true';
  const profileId = 'teenager';
  const baseProfile = await repo.getProfileById(profileId);
  const baseBalancePaise = baseProfile.financialSnapshot.balancePaise;
  const initialEventsLen = (repo.eventsByProfile[profileId] || []).length;

  // 1. Out-of-order: SUCCESS arrives before PENDING for tx_ooo_1
  const r1 = await repo.ingestEvent({
    source: 'razorpay',
    eventId: 'evt_ooo_success',
    txnRef: 'tx_ooo_1',
    profileId,
    targetState: 'SUCCESS',
    payload: { txnRef: 'tx_ooo_1', type: 'debit', amountPaise: 10_000 }
  });
  assert.equal(r1.status, 'applied');
  assert.equal(r1.state, 'SUCCESS');

  // Late PENDING arrives for tx_ooo_1 -> stored in inbox, causes NO transition, NO ledger append
  const r2 = await repo.ingestEvent({
    source: 'razorpay',
    eventId: 'evt_ooo_pending_late',
    txnRef: 'tx_ooo_1',
    profileId,
    targetState: 'PENDING',
    payload: { txnRef: 'tx_ooo_1', type: 'debit', amountPaise: 10_000 }
  });
  assert.equal(r2.status, 'ignored_stale');
  assert.equal(r2.state, 'SUCCESS');
  assert.equal(repo.webhookInbox.has('razorpay::evt_ooo_pending_late'), true);
  assert.equal(repo.eventsByProfile[profileId].length, initialEventsLen + 1);

  // 2. Duplicate delivery of evt_ooo_success -> duplicate, no transition, no extra ledger event
  const rDup = await repo.ingestEvent({
    source: 'razorpay',
    eventId: 'evt_ooo_success',
    txnRef: 'tx_ooo_1',
    profileId,
    targetState: 'REFUNDED'
  });
  assert.equal(rDup.status, 'duplicate');
  assert.equal(rDup.state, 'SUCCESS');
  assert.equal(repo.eventsByProfile[profileId].length, initialEventsLen + 1);

  // 3. Out-of-order REFUNDED arrives before SUCCESS (on PENDING txn tx_ooo_2)
  const r3a = await repo.ingestEvent({
    source: 'razorpay',
    eventId: 'evt_2_pending',
    txnRef: 'tx_ooo_2',
    profileId,
    targetState: 'PENDING',
    payload: { txnRef: 'tx_ooo_2', type: 'credit', amountPaise: 25_000 }
  });
  assert.equal(r3a.status, 'applied');

  const r3b = await repo.ingestEvent({
    source: 'razorpay',
    eventId: 'evt_2_refund_early',
    txnRef: 'tx_ooo_2',
    profileId,
    targetState: 'REFUNDED',
    payload: { txnRef: 'tx_ooo_2' }
  });
  assert.equal(r3b.status, 'ignored_stale');
  assert.equal(r3b.state, 'PENDING');
  assert.equal(repo.webhookInbox.has('razorpay::evt_2_refund_early'), true);

  // Derived view right now counts ONLY tx_ooo_1 (SUCCESS -10_000), ignoring PENDING tx_ooo_2
  const viewMid = await repo.getPaymentStateDerivedView(profileId);
  assert.equal(viewMid.totalDebitsPaise, 10_000);
  assert.equal(viewMid.totalCreditsPaise, 0);
  assert.equal(viewMid.derivedBalancePaise, baseBalancePaise - 10_000);
  assert.deepEqual(viewMid.counts, { PENDING: 1, SUCCESS: 1, FAILED: 0, REFUNDED: 0 });

  // Now SUCCESS arrives for tx_ooo_2, then a valid REFUNDED arrives for tx_ooo_1
  const r3c = await repo.ingestEvent({
    source: 'razorpay',
    eventId: 'evt_2_success',
    txnRef: 'tx_ooo_2',
    profileId,
    targetState: 'SUCCESS',
    payload: { txnRef: 'tx_ooo_2' }
  });
  assert.equal(r3c.status, 'applied');

  const r4 = await repo.ingestEvent({
    source: 'razorpay',
    eventId: 'evt_1_refund_valid',
    txnRef: 'tx_ooo_1',
    profileId,
    targetState: 'REFUNDED',
    payload: { txnRef: 'tx_ooo_1' }
  });
  assert.equal(r4.status, 'applied');
  assert.equal(r4.previousState, 'SUCCESS');
  assert.equal(r4.state, 'REFUNDED');

  // Late FAILED after REFUNDED is ignored_stale
  const r5 = await repo.ingestEvent({
    source: 'razorpay',
    eventId: 'evt_1_failed_late',
    txnRef: 'tx_ooo_1',
    profileId,
    targetState: 'FAILED'
  });
  assert.equal(r5.status, 'ignored_stale');
  assert.equal(r5.state, 'REFUNDED');

  // Derived view now counts ONLY tx_ooo_2 (SUCCESS +25_000), tx_ooo_1 is REFUNDED so excluded
  const viewFinal = await repo.getPaymentStateDerivedView(profileId);
  assert.equal(viewFinal.totalCreditsPaise, 25_000);
  assert.equal(viewFinal.totalDebitsPaise, 0);
  assert.equal(viewFinal.derivedBalancePaise, baseBalancePaise + 25_000);
  assert.deepEqual(viewFinal.counts, { PENDING: 0, SUCCESS: 1, FAILED: 0, REFUNDED: 1 });
});
