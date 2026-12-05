import test from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import { createApp } from '../src/app.js';
import { getDemoToken, authHeaders } from './_authHelper.js';
import { toPaise } from '../src/domain/money.js';
import {
  normalizeTransaction,
  applyStatusTransition,
  createRefundOrReversal,
  recordNewTransaction,
  queryTransactions,
  exportTransactionsCsv,
  computeTransactionSummary
} from '../src/domain/transactionService.js';

test('Normalizes legacy transactions into standardized integer-paise ISO schema', () => {
  const norm = normalizeTransaction(
    {
      txnId: 'TXN-LEG-1',
      amount: 199.95,
      type: 'debit',
      status: 'completed',
      timestamp: 'Today, 01:15 PM',
      category: 'Food',
      merchant: { name: 'Campus Cafeteria Mock', upiId: 'cafeteria@mockupi' }
    },
    { profileId: 'student_hostel' }
  );

  assert.equal(norm.amountPaise, 19995);
  assert.equal(norm.status, 'successful');
  assert.equal(norm.currency, 'INR');
  assert.equal(norm.bankAccountId, 'bank_state_4321');
  assert.equal(norm.paymentSource, 'finos');
  assert.equal(norm.simulated, true);
  assert.ok(/^\d{4}-\d{2}-\d{2}T/.test(norm.timestamp));
});

test('Payment status transition machine enforces valid transitions and updates balance once', () => {
  const pendingTxn = normalizeTransaction({
    txnId: 'TXN-PEND-1',
    profileId: 'student_hostel',
    type: 'debit',
    amountPaise: toPaise(300),
    status: 'pending',
    merchant: { name: 'Wi-Fi', upiId: 'wifi@mock' }
  });

  // Pending -> Successful deducts balance once
  const settled = applyStatusTransition({
    transaction: pendingTxn,
    nextStatus: 'successful',
    balancePaise: toPaise(1000)
  });
  assert.equal(settled.ok, true);
  assert.equal(settled.nextBalancePaise, toPaise(700));
  assert.equal(settled.transaction.status, 'successful');
  assert.equal(settled.transaction.balanceApplied, true);

  // Successful -> Failed is invalid
  const badTransition = applyStatusTransition({
    transaction: settled.transaction,
    nextStatus: 'failed',
    balancePaise: settled.nextBalancePaise
  });
  assert.equal(badTransition.ok, false);
  assert.equal(badTransition.statusCode, 409);

  // Pending -> Successful with insufficient funds rejects without clamping to zero
  const tooExpensive = normalizeTransaction({
    txnId: 'TXN-PEND-2',
    profileId: 'student_hostel',
    type: 'debit',
    amountPaise: toPaise(2000),
    status: 'pending',
    merchant: { name: 'Lab Kit', upiId: 'lab@mock' }
  });
  const insuff = applyStatusTransition({
    transaction: tooExpensive,
    nextStatus: 'successful',
    balancePaise: toPaise(500)
  });
  assert.equal(insuff.ok, false);
  assert.equal(insuff.statusCode, 409);
});

test('Idempotent transaction recording prevents duplicate balance deductions', () => {
  const first = recordNewTransaction({
    rawTxn: {
      txnId: 'TXN-IDEM-1',
      profileId: 'student_hostel',
      type: 'debit',
      amountPaise: toPaise(200),
      status: 'successful',
      idempotencyKey: 'idem_key_abc',
      merchant: { name: 'Cafeteria', upiId: 'caf@mock' }
    },
    existingTransactions: [],
    balancePaise: toPaise(1000)
  });

  assert.equal(first.ok, true);
  assert.equal(first.duplicate, false);
  assert.equal(first.nextBalancePaise, toPaise(800));

  const second = recordNewTransaction({
    rawTxn: {
      txnId: 'TXN-IDEM-2',
      profileId: 'student_hostel',
      type: 'debit',
      amountPaise: toPaise(200),
      status: 'successful',
      idempotencyKey: 'idem_key_abc',
      merchant: { name: 'Cafeteria', upiId: 'caf@mock' }
    },
    existingTransactions: [first.transaction],
    balancePaise: first.nextBalancePaise
  });

  assert.equal(second.ok, true);
  assert.equal(second.duplicate, true);
  assert.equal(second.nextBalancePaise, toPaise(800));
});

test('Refund credits original amount once and blocks duplicate refunds', () => {
  const orig = normalizeTransaction({
    txnId: 'TXN-ORIG-1',
    profileId: 'student_hostel',
    type: 'debit',
    amountPaise: toPaise(350),
    status: 'successful',
    merchant: { name: 'Bookstore', upiId: 'book@mock' }
  });

  const refund1 = createRefundOrReversal({
    originalTxn: orig,
    mode: 'refund',
    balancePaise: toPaise(1000)
  });
  assert.equal(refund1.ok, true);
  assert.equal(refund1.updatedOriginal.status, 'refunded');
  assert.equal(refund1.refundCreditTxn.originalTxnId, 'TXN-ORIG-1');
  assert.equal(refund1.nextBalancePaise, toPaise(1350));

  const refund2 = createRefundOrReversal({
    originalTxn: refund1.updatedOriginal,
    mode: 'refund',
    balancePaise: refund1.nextBalancePaise
  });
  assert.equal(refund2.ok, false);
  assert.equal(refund2.statusCode, 409);
});

test('Search, multi-criteria filtering, summary accuracy, and CSV formula injection protection', () => {
  const txns = [
    normalizeTransaction({
      txnId: 'TXN-1',
      profileId: 'student_hostel',
      type: 'debit',
      status: 'successful',
      paymentSource: 'google_pay',
      bankAccountId: 'bank_state_4321',
      amountPaise: toPaise(250),
      category: 'Food',
      note: '=SUM(A1:A5)',
      merchant: { name: 'Campus Cafeteria', upiId: 'caf@mock' }
    }),
    normalizeTransaction({
      txnId: 'TXN-2',
      profileId: 'student_hostel',
      type: 'debit',
      status: 'pending',
      paymentSource: 'phonepe',
      bankAccountId: 'bank_state_4321',
      amountPaise: toPaise(500),
      category: 'Subscription',
      note: 'Wi-Fi pending',
      merchant: { name: 'Campus Wi-Fi', upiId: 'wifi@mock' }
    }),
    normalizeTransaction({
      txnId: 'TXN-3',
      profileId: 'student_hostel',
      type: 'internal_transfer',
      status: 'successful',
      paymentSource: 'finos',
      bankAccountId: 'bank_state_4321',
      amountPaise: toPaise(400),
      category: 'Savings Goal',
      note: 'Vault transfer',
      merchant: { name: 'Savings Vault', upiId: 'vault@mock' }
    }),
    normalizeTransaction({
      txnId: 'TXN-4',
      profileId: 'student_hostel',
      type: 'credit',
      status: 'successful',
      paymentSource: 'finos',
      bankAccountId: 'bank_state_4321',
      amountPaise: toPaise(1000),
      category: 'Pocket Money',
      note: 'Allowance',
      merchant: { name: 'Family Vault', upiId: 'family@mock' }
    })
  ];

  // Summary excludes pending & internal transfer from expenses/income
  const summary = computeTransactionSummary(txns);
  assert.equal(summary.totalIncomePaise, toPaise(1000));
  assert.equal(summary.totalExpensesPaise, toPaise(250));
  assert.equal(summary.netCashFlowPaise, toPaise(750));
  assert.equal(summary.pendingCount, 1);

  // Filter by paymentSource = google_pay
  const gpayRes = queryTransactions(txns, { paymentSource: 'google_pay' });
  assert.equal(gpayRes.totalCount, 1);
  assert.equal(gpayRes.items[0].txnId, 'TXN-1');

  // CSV formula neutralization
  const csv = exportTransactionsCsv([txns[0]]);
  assert.ok(csv.includes('"\'=SUM(A1:A5)"'));
});

test('IF-01 HTTP endpoints support listing, filtering, status resolution, note/category update, refund, export & profile isolation', async () => {
  const { app } = createApp();
  const server = http.createServer(app);
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  const { port } = server.address();
  const baseUrl = `http://127.0.0.1:${port}/api/v1`;

  try {
    const tokHostel = await getDemoToken(baseUrl, 'student_hostel');
    const tokDay = await getDemoToken(baseUrl, 'student_dayscholar');

    // List Student A transactions (includes seeded successful, pending, failed, refunded across GPay/PhonePe/Paytm/FinOS)
    const listRes = await fetch(`${baseUrl}/transactions/student_hostel`, { headers: authHeaders(tokHostel) });
    assert.equal(listRes.status, 200);
    const listBody = await listRes.json();
    assert.ok(listBody.totalCount >= 8);
    assert.ok(listBody.facets.paymentSources.includes('google_pay'));
    assert.ok(listBody.facets.paymentSources.includes('phonepe'));
    assert.ok(listBody.facets.paymentSources.includes('paytm'));

    // Profile isolation: Student B must not contain Student A's transactions
    const dayRes = await fetch(`${baseUrl}/transactions/student_dayscholar`, { headers: authHeaders(tokDay) });
    const dayBody = await dayRes.json();
    assert.equal(
      dayBody.transactions.some((t) => t.txnId === 'TXN-MOCK-STU-A-PEND'),
      false
    );

    // Transition pending transaction -> successful updates balance once
    const pendRes = await fetch(
      `${baseUrl}/transactions/student_hostel/TXN-MOCK-STU-A-PEND/status`,
      {
        method: 'POST',
        headers: authHeaders(tokHostel, { 'Content-Type': 'application/json' }),
        body: JSON.stringify({ status: 'successful', reason: 'Demo settled' })
      }
    );
    assert.equal(pendRes.status, 200);
    const pendBody = await pendRes.json();
    assert.equal(pendBody.transaction.status, 'successful');
    assert.equal(pendBody.balancePaise, listBody.balancePaise - toPaise(299));

    // Patch note & category without altering amount
    const patchRes = await fetch(
      `${baseUrl}/transactions/student_hostel/TXN-MOCK-STU-A1`,
      {
        method: 'PATCH',
        headers: authHeaders(tokHostel, { 'Content-Type': 'application/json' }),
        body: JSON.stringify({ note: 'Updated lunch note', category: 'Cafeteria' })
      }
    );
    assert.equal(patchRes.status, 200);
    const patchBody = await patchRes.json();
    assert.equal(patchBody.transaction.note, 'Updated lunch note');
    assert.equal(patchBody.transaction.amountPaise, toPaise(250));

    // Refund TXN-MOCK-STU-A1 once, then reject duplicate refund
    const refRes = await fetch(
      `${baseUrl}/transactions/student_hostel/TXN-MOCK-STU-A1/refund`,
      {
        method: 'POST',
        headers: authHeaders(tokHostel, { 'Content-Type': 'application/json' }),
        body: JSON.stringify({ mode: 'refund', reason: 'Demo refund' })
      }
    );
    assert.equal(refRes.status, 201);

    const dupRefRes = await fetch(
      `${baseUrl}/transactions/student_hostel/TXN-MOCK-STU-A1/refund`,
      {
        method: 'POST',
        headers: authHeaders(tokHostel, { 'Content-Type': 'application/json' }),
        body: JSON.stringify({ mode: 'refund' })
      }
    );
    assert.equal(dupRefRes.status, 409);

    // Export CSV
    const csvRes = await fetch(`${baseUrl}/transactions/student_hostel/export?status=successful`, { headers: authHeaders(tokHostel) });
    assert.equal(csvRes.status, 200);
    const csvText = await csvRes.text();
    assert.ok(csvText.startsWith('txnId,profileId'));
    assert.equal(csvText.includes('student_dayscholar'), false);
  } finally {
    await new Promise((resolve) => server.close(resolve));
  }
});
