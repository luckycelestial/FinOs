// Unified Transaction History & Payment Status Domain Service (Pure JS — Zero Express/Browser Imports)

import { toPaise, fromPaise, addPaise, subtractPaise } from './money.js';

export const PAYMENT_STATUSES = [
  'initiated',
  'processing',
  'pending',
  'successful',
  'failed',
  'cancelled',
  'reversed',
  'refunded'
];

export const PAYMENT_SOURCES = ['finos', 'google_pay', 'phonepe', 'paytm', 'other'];

export const TRANSACTION_TYPES = ['debit', 'credit', 'internal_transfer'];

export const VALID_STATUS_TRANSITIONS = {
  initiated: ['processing', 'pending', 'cancelled', 'failed'],
  processing: ['pending', 'successful', 'failed'],
  pending: ['successful', 'failed', 'cancelled'],
  successful: ['reversed', 'refunded'],
  failed: [],
  cancelled: [],
  reversed: [],
  refunded: []
};

export const BANK_ACCOUNTS_BY_PROFILE = {
  teenager: [
    { bankAccountId: 'bank_junior_1904', label: 'FinOS Junior Mock Vault •••• 1904', bankName: 'FinOS Junior Mock Vault' }
  ],
  student_hostel: [
    { bankAccountId: 'bank_state_4321', label: 'State Mock Bank •••• 4321', bankName: 'State Mock Bank' },
    { bankAccountId: 'bank_hdfc_7712', label: 'Campus Savings Mock •••• 7712', bankName: 'Campus Savings Mock' }
  ],
  student_dayscholar: [
    { bankAccountId: 'bank_state_4321', label: 'State Mock Bank •••• 4321', bankName: 'State Mock Bank' },
    { bankAccountId: 'bank_hdfc_7712', label: 'Campus Savings Mock •••• 7712', bankName: 'Campus Savings Mock' }
  ],
  professional: [
    { bankAccountId: 'bank_apex_8842', label: 'Apex Corporate Mock Bank •••• 8842', bankName: 'Apex Corporate Mock Bank' },
    { bankAccountId: 'bank_wealth_3319', label: 'FinOS Wealth Savings •••• 3319', bankName: 'FinOS Wealth Savings' }
  ],
  parent: [
    { bankAccountId: 'bank_family_6710', label: 'Family Trust Mock Bank •••• 6710', bankName: 'Family Trust Mock Bank' }
  ],
  business: [
    { bankAccountId: 'bank_merchant_9025', label: 'Merchant Current Mock Bank •••• 9025', bankName: 'Merchant Current Mock Bank' }
  ]
};

export function getPrimaryBankAccount(profileId) {
  const list = BANK_ACCOUNTS_BY_PROFILE[profileId] || BANK_ACCOUNTS_BY_PROFILE.student_hostel;
  return list[0];
}

export function normalizeLegacyStatus(rawStatus) {
  const s = String(rawStatus || 'successful').trim().toLowerCase();
  if (s === 'completed' || s === 'success') return 'successful';
  if (PAYMENT_STATUSES.includes(s)) return s;
  return 'successful';
}

export function normalizeLegacyTimestamp(rawTimestamp, fallbackDate = new Date()) {
  if (!rawTimestamp) return fallbackDate.toISOString();
  const str = String(rawTimestamp).trim();
  // Already ISO-like
  if (/^\d{4}-\d{2}-\d{2}T/.test(str)) {
    const parsed = Date.parse(str);
    if (Number.isFinite(parsed)) return new Date(parsed).toISOString();
  }
  const parsed = Date.parse(str);
  if (Number.isFinite(parsed)) return new Date(parsed).toISOString();

  // Handle legacy strings like "Today, 01:15 PM" or "Yesterday, 06:20 PM"
  const lower = str.toLowerCase();
  const d = new Date(fallbackDate);
  if (lower.startsWith('yesterday')) {
    d.setDate(d.getDate() - 1);
  } else if (lower.startsWith('mon')) {
    d.setDate(d.getDate() - 3);
  }
  const timeMatch = str.match(/(\d{1,2}):(\d{2})\s*(AM|PM)/i);
  if (timeMatch) {
    let hour = Number(timeMatch[1]);
    const min = Number(timeMatch[2]);
    const ampm = timeMatch[3].toUpperCase();
    if (ampm === 'PM' && hour < 12) hour += 12;
    if (ampm === 'AM' && hour === 12) hour = 0;
    d.setHours(hour, min, 0, 0);
  }
  return d.toISOString();
}

export function normalizeTransaction(raw, defaults = {}) {
  const profileId = raw.profileId || defaults.profileId || 'student_hostel';
  const primaryBank = getPrimaryBankAccount(profileId);
  const amountPaise =
    typeof raw.amountPaise === 'number' && Number.isInteger(raw.amountPaise)
      ? raw.amountPaise
      : toPaise(raw.amount || 0);

  const rawCategory = raw.category || raw.merchant?.category || 'General';
  const entityId =
    raw.entityId ||
    raw.entityType ||
    (rawCategory === 'Savings Goal' || rawCategory === 'Investment'
      ? 'internal_transfer'
      : profileId === 'business'
        ? 'business'
        : 'personal');

  const rawType = raw.type || 'debit';
  const type =
    TRANSACTION_TYPES.includes(rawType)
      ? rawType
      : entityId === 'internal_transfer'
        ? 'internal_transfer'
        : 'debit';

  const status = normalizeLegacyStatus(raw.status);
  const timestamp = normalizeLegacyTimestamp(raw.timestamp);

  const merchant = {
    id: raw.merchant?.id || 'merchant_generic',
    name: raw.merchant?.name || 'UPI Counterparty',
    upiId: raw.merchant?.upiId || 'counterparty@mock',
    category: raw.merchant?.category || rawCategory,
    avatarBg: raw.merchant?.avatarBg || undefined,
    initial: raw.merchant?.initial || (raw.merchant?.name ? raw.merchant.name.charAt(0).toUpperCase() : 'U')
  };

  const paymentSource = PAYMENT_SOURCES.includes(raw.paymentSource)
    ? raw.paymentSource
    : 'finos';

  const statusHistory =
    Array.isArray(raw.statusHistory) && raw.statusHistory.length > 0
      ? raw.statusHistory
      : [{ status, timestamp, reason: 'Normalized transaction record' }];

  return {
    txnId: raw.txnId || `TXN-MOCK-${Date.now()}`,
    profileId,
    entityId,
    entityType: entityId, // Backward-compatible alias for Stage 2 engines
    bankAccountId: raw.bankAccountId || primaryBank.bankAccountId,
    bankAccountLabel: raw.bankAccountLabel || primaryBank.label,
    paymentSource,
    type,
    amountPaise,
    currency: raw.currency || 'INR',
    merchant,
    category: rawCategory,
    subcategory: raw.subcategory || null,
    note: raw.note || '',
    timestamp,
    status,
    statusHistory,
    utr: raw.utr || `6289${Math.floor(10000000 + Math.random() * 90000000)}`,
    paymentMethod: raw.paymentMethod || (type === 'internal_transfer' ? 'INTERNAL_VAULT' : 'UPI'),
    idempotencyKey: raw.idempotencyKey || null,
    originalTxnId: raw.originalTxnId || null,
    refundedByTxnId: raw.refundedByTxnId || null,
    ingestionSource: raw.ingestionSource || 'demo_seed',
    balanceApplied:
      typeof raw.balanceApplied === 'boolean' ? raw.balanceApplied : status === 'successful',
    ambiguous: Boolean(raw.ambiguous),
    simulated: true
  };
}

export function isValidStatusTransition(fromStatus, toStatus) {
  const allowed = VALID_STATUS_TRANSITIONS[fromStatus] || [];
  return allowed.includes(toStatus);
}

/**
 * Transitions a transaction's payment status with strict lifecycle & single-balance-effect rules.
 */
export function applyStatusTransition({ transaction, nextStatus, balancePaise, reason = '', now = new Date() }) {
  if (!PAYMENT_STATUSES.includes(nextStatus)) {
    return { ok: false, statusCode: 400, error: `Invalid payment status: ${nextStatus}` };
  }

  if (!isValidStatusTransition(transaction.status, nextStatus)) {
    return {
      ok: false,
      statusCode: 409,
      error: `Invalid state transition from "${transaction.status}" to "${nextStatus}".`
    };
  }

  const ts = (now instanceof Date ? now : new Date()).toISOString();
  let nextBalancePaise = balancePaise;
  let balanceApplied = Boolean(transaction.balanceApplied);

  // Only settling into 'successful' updates balance, and only once!
  if (nextStatus === 'successful' && !balanceApplied) {
    if (transaction.type === 'debit' || transaction.type === 'internal_transfer') {
      if (transaction.amountPaise > balancePaise) {
        return {
          ok: false,
          statusCode: 409,
          error: 'Insufficient demo balance to settle pending transaction.'
        };
      }
      nextBalancePaise = subtractPaise(balancePaise, transaction.amountPaise);
    } else if (transaction.type === 'credit') {
      nextBalancePaise = addPaise(balancePaise, transaction.amountPaise);
    }
    balanceApplied = true;
  }

  const updated = {
    ...transaction,
    status: nextStatus,
    balanceApplied,
    statusHistory: [
      ...(transaction.statusHistory || []),
      { status: nextStatus, timestamp: ts, reason: reason || `Transitioned to ${nextStatus}` }
    ]
  };

  return {
    ok: true,
    transaction: updated,
    nextBalancePaise
  };
}

/**
 * Creates a simulated refund or reversal linked to an original successful debit transaction.
 * Prevents duplicate refunds/reversals.
 */
export function createRefundOrReversal({
  originalTxn,
  mode = 'refund', // 'refund' | 'reversal'
  balancePaise,
  reason = '',
  now = new Date()
}) {
  if (!originalTxn) {
    return { ok: false, statusCode: 404, error: 'Original transaction not found.' };
  }
  if (originalTxn.type !== 'debit') {
    return { ok: false, statusCode: 400, error: 'Only debit transactions can be refunded or reversed.' };
  }
  if (originalTxn.refundedByTxnId || originalTxn.status === 'refunded' || originalTxn.status === 'reversed') {
    return { ok: false, statusCode: 409, error: 'Original transaction has already been refunded or reversed.' };
  }
  if (originalTxn.status !== 'successful') {
    return {
      ok: false,
      statusCode: 409,
      error: `Cannot refund transaction in "${originalTxn.status}" status.`
    };
  }

  const targetOriginalStatus = mode === 'reversal' ? 'reversed' : 'refunded';
  const ts = (now instanceof Date ? now : new Date()).toISOString();
  const refundTxnId = `TXN-MOCK-REF-${Date.now().toString().slice(-6)}${Math.floor(100 + Math.random() * 900)}`;

  const updatedOriginal = {
    ...originalTxn,
    status: targetOriginalStatus,
    refundedByTxnId: refundTxnId,
    statusHistory: [
      ...(originalTxn.statusHistory || []),
      {
        status: targetOriginalStatus,
        timestamp: ts,
        reason: reason || `${mode === 'reversal' ? 'Reversed' : 'Refunded'} by ${refundTxnId}`
      }
    ]
  };

  const refundCreditTxn = normalizeTransaction(
    {
      txnId: refundTxnId,
      profileId: originalTxn.profileId,
      entityId: originalTxn.entityId,
      bankAccountId: originalTxn.bankAccountId,
      bankAccountLabel: originalTxn.bankAccountLabel,
      paymentSource: originalTxn.paymentSource,
      type: 'credit',
      amountPaise: originalTxn.amountPaise,
      currency: originalTxn.currency,
      merchant: {
        ...originalTxn.merchant,
        name: `${originalTxn.merchant.name} (${mode === 'reversal' ? 'Reversal' : 'Refund'})`
      },
      category: originalTxn.category,
      subcategory: mode === 'reversal' ? 'Reversal' : 'Refund',
      note: reason || `${mode === 'reversal' ? 'Reversal' : 'Refund'} for ${originalTxn.txnId}`,
      timestamp: ts,
      status: 'successful',
      statusHistory: [{ status: 'successful', timestamp: ts, reason: `Linked to ${originalTxn.txnId}` }],
      paymentMethod: originalTxn.paymentMethod,
      originalTxnId: originalTxn.txnId,
      ingestionSource: 'finos_refund_engine',
      balanceApplied: true
    },
    { profileId: originalTxn.profileId }
  );

  const nextBalancePaise = addPaise(balancePaise, originalTxn.amountPaise);

  return {
    ok: true,
    updatedOriginal,
    refundCreditTxn,
    nextBalancePaise
  };
}

/**
 * Records a new simulated transaction with idempotency and balance safeguards.
 */
export function recordNewTransaction({ rawTxn, existingTransactions = [], balancePaise }) {
  if (rawTxn.idempotencyKey) {
    const duplicate = existingTransactions.find(
      (t) => t.idempotencyKey && t.idempotencyKey === rawTxn.idempotencyKey
    );
    if (duplicate) {
      return {
        ok: true,
        duplicate: true,
        transaction: duplicate,
        nextBalancePaise: balancePaise
      };
    }
  }

  const normalized = normalizeTransaction(rawTxn, { profileId: rawTxn.profileId });
  let nextBalancePaise = balancePaise;

  if (normalized.status === 'successful') {
    if (normalized.type === 'debit' || normalized.type === 'internal_transfer') {
      if (normalized.amountPaise > balancePaise) {
        return {
          ok: false,
          statusCode: 409,
          error: 'Insufficient demo funds. Transaction rejected.'
        };
      }
      nextBalancePaise = subtractPaise(balancePaise, normalized.amountPaise);
    } else if (normalized.type === 'credit') {
      nextBalancePaise = addPaise(balancePaise, normalized.amountPaise);
    }
    normalized.balanceApplied = true;
  } else {
    normalized.balanceApplied = false;
  }

  return {
    ok: true,
    duplicate: false,
    transaction: normalized,
    nextBalancePaise
  };
}

/**
 * Computes summary purely from provided (filtered) transactions.
 */
export function computeTransactionSummary(transactions = []) {
  let totalIncomePaise = 0;
  let totalExpensesPaise = 0;
  let refundTotalsPaise = 0;
  let internalTransfersPaise = 0;
  let successfulCount = 0;
  let pendingCount = 0;
  let failedCount = 0;
  let cancelledCount = 0;
  let refundedCount = 0;

  for (const txn of transactions) {
    const status = normalizeLegacyStatus(txn.status);
    const amountPaise = Number(txn.amountPaise || 0);

    if (status === 'successful') successfulCount += 1;
    else if (status === 'pending' || status === 'initiated' || status === 'processing') pendingCount += 1;
    else if (status === 'failed') failedCount += 1;
    else if (status === 'cancelled') cancelledCount += 1;
    else if (status === 'refunded' || status === 'reversed') {
      refundedCount += 1;
      refundTotalsPaise += amountPaise;
    }

    // Internal transfers never count as consumption expenses or consolidated income
    if (
      txn.type === 'internal_transfer' ||
      txn.entityId === 'internal_transfer' ||
      txn.category === 'Savings Goal' ||
      txn.category === 'Investment'
    ) {
      if (status === 'successful') internalTransfersPaise += amountPaise;
      continue;
    }

    // Only successful non-refund credits count as income; refund credits are tracked separately
    if (status === 'successful') {
      if (txn.type === 'credit') {
        if (txn.originalTxnId) {
          // Refund/reversal credit already reflected in refundTotalsPaise
        } else {
          totalIncomePaise += amountPaise;
        }
      } else if (txn.type === 'debit') {
        totalExpensesPaise += amountPaise;
      }
    }
  }

  return {
    totalIncomePaise,
    totalExpensesPaise,
    netCashFlowPaise: totalIncomePaise - totalExpensesPaise,
    refundTotalsPaise,
    internalTransfersPaise,
    successfulCount,
    pendingCount,
    failedCount,
    cancelledCount,
    refundedCount,
    totalCount: transactions.length
  };
}

/**
 * Filters, sorts, and paginates transactions for a single profile.
 */
export function queryTransactions(transactions = [], filters = {}) {
  const q = String(filters.q || '').trim().toLowerCase();
  const status = filters.status && filters.status !== 'all' ? String(filters.status).toLowerCase() : null;
  const type = filters.type && filters.type !== 'all' ? String(filters.type).toLowerCase() : null;
  const category = filters.category && filters.category !== 'all' ? String(filters.category).toLowerCase() : null;
  const bankAccountId =
    filters.bankAccountId && filters.bankAccountId !== 'all' ? String(filters.bankAccountId) : null;
  const paymentSource =
    filters.paymentSource && filters.paymentSource !== 'all' ? String(filters.paymentSource).toLowerCase() : null;

  const dateFromMs = filters.dateFrom ? Date.parse(`${filters.dateFrom}T00:00:00.000Z`) : null;
  const dateToMs = filters.dateTo ? Date.parse(`${filters.dateTo}T23:59:59.999Z`) : null;
  const minPaise =
    filters.minAmount !== undefined && filters.minAmount !== '' && filters.minAmount !== null
      ? toPaise(filters.minAmount)
      : null;
  const maxPaise =
    filters.maxAmount !== undefined && filters.maxAmount !== '' && filters.maxAmount !== null
      ? toPaise(filters.maxAmount)
      : null;

  const filtered = transactions.filter((txn) => {
    if (q) {
      const hay = `${txn.merchant?.name || ''} ${txn.merchant?.upiId || ''} ${txn.txnId} ${txn.note || ''} ${txn.utr || ''} ${txn.category || ''}`.toLowerCase();
      if (!hay.includes(q)) return false;
    }
    if (status && txn.status !== status) return false;
    if (type && txn.type !== type) return false;
    if (category && String(txn.category || '').toLowerCase() !== category) return false;
    if (bankAccountId && txn.bankAccountId !== bankAccountId) return false;
    if (paymentSource && txn.paymentSource !== paymentSource) return false;

    const tsMs = Date.parse(txn.timestamp);
    if (dateFromMs && Number.isFinite(tsMs) && tsMs < dateFromMs) return false;
    if (dateToMs && Number.isFinite(tsMs) && tsMs > dateToMs) return false;

    if (minPaise !== null && txn.amountPaise < minPaise) return false;
    if (maxPaise !== null && txn.amountPaise > maxPaise) return false;

    return true;
  });

  const sortBy = filters.sortBy || 'newest';
  const sorted = [...filtered].sort((a, b) => {
    if (sortBy === 'oldest') return Date.parse(a.timestamp) - Date.parse(b.timestamp);
    if (sortBy === 'amount_desc') return b.amountPaise - a.amountPaise;
    if (sortBy === 'amount_asc') return a.amountPaise - b.amountPaise;
    return Date.parse(b.timestamp) - Date.parse(a.timestamp);
  });

  const summary = computeTransactionSummary(sorted);

  const page = Math.max(1, Number(filters.page) || 1);
  const limit = Math.min(200, Math.max(1, Number(filters.limit) || 50));
  const start = (page - 1) * limit;
  const items = sorted.slice(start, start + limit);

  // Build facets from full profile transactions for dropdown options
  const categories = [...new Set(transactions.map((t) => t.category).filter(Boolean))].sort();
  const bankAccountsMap = new Map();
  for (const t of transactions) {
    if (t.bankAccountId) bankAccountsMap.set(t.bankAccountId, t.bankAccountLabel || t.bankAccountId);
  }
  const paymentSources = [...new Set(transactions.map((t) => t.paymentSource).filter(Boolean))];
  const statuses = [...new Set(transactions.map((t) => t.status).filter(Boolean))];

  return {
    items,
    allFiltered: sorted,
    totalCount: sorted.length,
    page,
    limit,
    hasMore: start + items.length < sorted.length,
    summary,
    facets: {
      categories,
      bankAccounts: [...bankAccountsMap.entries()].map(([id, label]) => ({ id, label })),
      paymentSources,
      statuses
    }
  };
}

/**
 * Neutralizes spreadsheet formula injection (CWE-1236) and formats RFC-4180 CSV cells.
 */
export function sanitizeCsvCell(value) {
  const str = String(value ?? '');
  const neutralized = /^[=+\-@\t\r]/.test(str) ? `'${str}` : str;
  const escaped = neutralized.replace(/"/g, '""');
  return `"${escaped}"`;
}

export function exportTransactionsCsv(transactions = []) {
  const headers = [
    'txnId',
    'profileId',
    'timestamp_iso',
    'merchant_name',
    'merchant_upi',
    'type',
    'status',
    'amount_inr',
    'amount_paise',
    'currency',
    'category',
    'subcategory',
    'entity_id',
    'bank_account_id',
    'payment_source',
    'payment_method',
    'utr',
    'original_txn_id',
    'note',
    'simulated'
  ];

  const rows = transactions.map((txn) =>
    [
      txn.txnId,
      txn.profileId,
      txn.timestamp,
      txn.merchant?.name || '',
      txn.merchant?.upiId || '',
      txn.type,
      txn.status,
      fromPaise(txn.amountPaise).toFixed(2),
      txn.amountPaise,
      txn.currency || 'INR',
      txn.category || '',
      txn.subcategory || '',
      txn.entityId || '',
      txn.bankAccountId || '',
      txn.paymentSource || '',
      txn.paymentMethod || '',
      txn.utr || '',
      txn.originalTxnId || '',
      txn.note || '',
      'true'
    ]
      .map(sanitizeCsvCell)
      .join(',')
  );

  return [headers.join(','), ...rows].join('\n');
}

export function getIsoWeekStart(rawTimestamp) {
  const ms = Date.parse(rawTimestamp || '');
  const d = new Date(Number.isFinite(ms) ? ms : Date.now());
  const utcDay = d.getUTCDay(); // 0=Sun..6=Sat
  const diffToMonday = utcDay === 0 ? -6 : 1 - utcDay;
  d.setUTCDate(d.getUTCDate() + diffToMonday);
  return d.toISOString().slice(0, 10);
}

/**
 * Pure derived weekly state view rebuildable from immutable transactions + linked category decisions.
 */
export function buildWeeklyCategoryView(transactions = [], decisionsByTxn = {}, options = {}) {
  const bucketMap = new Map();
  const weekTotalsMap = new Map();
  let minWeekStart = null;
  let maxWeekStart = null;

  for (const rawTxn of transactions) {
    const status = String(rawTxn.status || 'successful').toLowerCase();
    if (status !== 'successful' && status !== 'completed') continue;
    if (options.cutoffIso && String(rawTxn.timestamp) > String(options.cutoffIso)) continue;

    const dec = decisionsByTxn[rawTxn.txnId];
    const category = dec?.finalCategory || rawTxn.category || 'General';
    const entityType = dec?.entityType || rawTxn.entityId || rawTxn.entityType || 'personal';
    const amountPaise =
      typeof rawTxn.amountPaise === 'number' ? rawTxn.amountPaise : toPaise(rawTxn.amount || 0);
    const weekStart = getIsoWeekStart(rawTxn.timestamp);

    if (!minWeekStart || weekStart < minWeekStart) minWeekStart = weekStart;
    if (!maxWeekStart || weekStart > maxWeekStart) maxWeekStart = weekStart;

    const rowKey = `${weekStart}::${category}::${entityType}`;
    if (!bucketMap.has(rowKey)) {
      bucketMap.set(rowKey, {
        weekStart,
        category,
        entityType,
        txnCount: 0,
        totalDebitPaise: 0,
        totalCreditPaise: 0,
        netCashPaise: 0
      });
    }
    const row = bucketMap.get(rowKey);
    row.txnCount += 1;

    if (!weekTotalsMap.has(weekStart)) {
      weekTotalsMap.set(weekStart, {
        weekStart,
        byCategoryPaise: {},
        totalSpendPaise: 0,
        totalIncomePaise: 0,
        internalTransferPaise: 0,
        netCashPaise: 0
      });
    }
    const wk = weekTotalsMap.get(weekStart);

    const isInternal =
      rawTxn.type === 'internal_transfer' ||
      entityType === 'internal_transfer' ||
      category === 'Savings Goal' ||
      category === 'Investment';

    if (rawTxn.type === 'credit') {
      row.totalCreditPaise += amountPaise;
      row.netCashPaise += amountPaise;
      if (isInternal) {
        wk.internalTransferPaise += amountPaise;
      } else {
        wk.totalIncomePaise += amountPaise;
        wk.netCashPaise += amountPaise;
      }
    } else if (isInternal) {
      row.totalDebitPaise += amountPaise;
      row.netCashPaise -= amountPaise;
      wk.internalTransferPaise += amountPaise;
    } else {
      row.totalDebitPaise += amountPaise;
      row.netCashPaise -= amountPaise;
      wk.totalSpendPaise += amountPaise;
      wk.netCashPaise -= amountPaise;
      wk.byCategoryPaise[category] = (wk.byCategoryPaise[category] || 0) + amountPaise;
    }
  }

  // Continuous chronologically sorted week timeline (zero-filled for empty weeks between min and max)
  const weeks = [];
  if (minWeekStart && maxWeekStart) {
    let cursorMs = Date.parse(`${minWeekStart}T00:00:00Z`);
    const endMs = Date.parse(`${maxWeekStart}T00:00:00Z`);
    while (cursorMs <= endMs && weeks.length < 520) {
      const wkKey = new Date(cursorMs).toISOString().slice(0, 10);
      weeks.push(
        weekTotalsMap.get(wkKey) || {
          weekStart: wkKey,
          byCategoryPaise: {},
          totalSpendPaise: 0,
          totalIncomePaise: 0,
          internalTransferPaise: 0,
          netCashPaise: 0
        }
      );
      cursorMs += 7 * 86_400_000;
    }
  }

  const rows = [...bucketMap.values()].sort((a, b) =>
    a.weekStart === b.weekStart ? a.category.localeCompare(b.category) : a.weekStart.localeCompare(b.weekStart)
  );

  return {
    rows,
    weeks
  };
}
