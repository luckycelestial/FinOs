// Standardized Frontend Transaction Model, Normalization, Filtering, Receipt & CSV Utilities

import { toPaise, fromPaise } from './money.js';
import { formatINR } from './mockData.js';

export const PAYMENT_SOURCE_META = {
  finos: { id: 'finos', label: 'FinOS' },
  google_pay: { id: 'google_pay', label: 'Google Pay' },
  phonepe: { id: 'phonepe', label: 'PhonePe' },
  paytm: { id: 'paytm', label: 'Paytm' },
  other: { id: 'other', label: 'Other UPI' }
};

export const STATUS_META = {
  initiated: { label: 'Initiated', color: '#94a3b8', bg: '#1e293b' },
  processing: { label: 'Processing', color: '#60a5fa', bg: '#172542' },
  pending: { label: 'Pending', color: '#fbbf24', bg: '#291e0b' },
  successful: { label: 'Successful', color: '#34d399', bg: '#0d3326' },
  failed: { label: 'Failed', color: '#f87171', bg: '#331418' },
  cancelled: { label: 'Cancelled', color: '#94a3b8', bg: '#1e293b' },
  reversed: { label: 'Reversed', color: '#fb923c', bg: '#2e1a0c' },
  refunded: { label: 'Refunded', color: '#a78bfa', bg: '#22183a' }
};

export const BANK_ACCOUNTS_BY_PROFILE = {
  teenager: [
    { bankAccountId: 'bank_junior_1904', label: 'FinOS Junior Mock Vault •••• 1904' }
  ],
  student_hostel: [
    { bankAccountId: 'bank_state_4321', label: 'State Mock Bank •••• 4321' },
    { bankAccountId: 'bank_hdfc_7712', label: 'Campus Savings Mock •••• 7712' }
  ],
  student_dayscholar: [
    { bankAccountId: 'bank_state_4321', label: 'State Mock Bank •••• 4321' },
    { bankAccountId: 'bank_hdfc_7712', label: 'Campus Savings Mock •••• 7712' }
  ],
  professional: [
    { bankAccountId: 'bank_apex_8842', label: 'Apex Corporate Mock Bank •••• 8842' },
    { bankAccountId: 'bank_wealth_3319', label: 'FinOS Wealth Savings •••• 3319' }
  ],
  parent: [
    { bankAccountId: 'bank_family_6710', label: 'Family Trust Mock Bank •••• 6710' }
  ],
  business: [
    { bankAccountId: 'bank_merchant_9025', label: 'Merchant Current Mock Bank •••• 9025' }
  ]
};

export function normalizeClientStatus(rawStatus) {
  const s = String(rawStatus || 'successful').trim().toLowerCase();
  if (s === 'completed' || s === 'success') return 'successful';
  if (STATUS_META[s]) return s;
  return 'successful';
}

export function normalizeClientTimestamp(rawTimestamp, fallbackDate = new Date()) {
  if (!rawTimestamp) return fallbackDate.toISOString();
  const str = String(rawTimestamp).trim();
  if (/^\d{4}-\d{2}-\d{2}T/.test(str)) {
    const parsed = Date.parse(str);
    if (Number.isFinite(parsed)) return new Date(parsed).toISOString();
  }
  const parsed = Date.parse(str);
  if (Number.isFinite(parsed)) return new Date(parsed).toISOString();

  const lower = str.toLowerCase();
  const d = new Date(fallbackDate);
  if (lower.startsWith('yesterday')) d.setDate(d.getDate() - 1);
  else if (lower.startsWith('mon')) d.setDate(d.getDate() - 3);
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

export function normalizeClientTransaction(raw, profileId = 'student_hostel') {
  const banks = BANK_ACCOUNTS_BY_PROFILE[profileId] || BANK_ACCOUNTS_BY_PROFILE.student_hostel;
  const primaryBank = banks[0];
  const amountPaise =
    typeof raw.amountPaise === 'number' && Number.isInteger(raw.amountPaise)
      ? raw.amountPaise
      : toPaise(raw.amount || 0);

  const status = normalizeClientStatus(raw.status);
  const timestamp = normalizeClientTimestamp(raw.timestamp);
  const category = raw.category || raw.merchant?.category || 'General';
  const entityId =
    raw.entityId ||
    raw.entityType ||
    (category === 'Savings Goal' || category === 'Investment'
      ? 'internal_transfer'
      : profileId === 'business'
        ? 'business'
        : 'personal');

  const type =
    raw.type === 'credit' || raw.type === 'internal_transfer' || raw.type === 'debit'
      ? raw.type
      : entityId === 'internal_transfer'
        ? 'internal_transfer'
        : 'debit';

  return {
    ...raw,
    txnId: raw.txnId || `TXN-MOCK-${Date.now()}`,
    profileId: raw.profileId || profileId,
    entityId,
    entityType: entityId,
    bankAccountId: raw.bankAccountId || primaryBank.bankAccountId,
    bankAccountLabel: raw.bankAccountLabel || primaryBank.label,
    paymentSource: PAYMENT_SOURCE_META[raw.paymentSource] ? raw.paymentSource : 'finos',
    type,
    amountPaise,
    amount: fromPaise(amountPaise),
    currency: raw.currency || 'INR',
    category,
    subcategory: raw.subcategory || null,
    note: raw.note || '',
    timestamp,
    status,
    statusHistory:
      Array.isArray(raw.statusHistory) && raw.statusHistory.length > 0
        ? raw.statusHistory
        : [{ status, timestamp, reason: 'Recorded transaction' }],
    utr: raw.utr || '628900000000',
    paymentMethod: raw.paymentMethod || 'UPI',
    idempotencyKey: raw.idempotencyKey || null,
    originalTxnId: raw.originalTxnId || null,
    refundedByTxnId: raw.refundedByTxnId || null,
    ingestionSource: raw.ingestionSource || 'demo_seed',
    simulated: true
  };
}

export function formatTxnDateTime(iso) {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return String(iso || '');
  return d.toLocaleString('en-IN', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
    hour12: true
  });
}

export function getDateGroupLabel(iso) {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return 'Earlier';

  const now = new Date();
  const startOfToday = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime();
  const startOfTxn = new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime();
  const diffDays = Math.round((startOfToday - startOfTxn) / 86_400_000);

  if (diffDays === 0) return 'Today';
  if (diffDays === 1) return 'Yesterday';
  return d.toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric' });
}

export function computeClientSummary(transactions = []) {
  let totalIncomePaise = 0;
  let totalExpensesPaise = 0;
  let refundTotalsPaise = 0;
  let successfulCount = 0;
  let pendingCount = 0;
  let failedCount = 0;

  for (const txn of transactions) {
    const status = normalizeClientStatus(txn.status);
    const amountPaise = typeof txn.amountPaise === 'number' ? txn.amountPaise : toPaise(txn.amount || 0);

    if (status === 'successful') successfulCount += 1;
    else if (status === 'pending' || status === 'initiated' || status === 'processing') pendingCount += 1;
    else if (status === 'failed') failedCount += 1;
    else if (status === 'refunded' || status === 'reversed') refundTotalsPaise += amountPaise;

    if (
      txn.type === 'internal_transfer' ||
      txn.entityId === 'internal_transfer' ||
      txn.category === 'Savings Goal' ||
      txn.category === 'Investment'
    ) {
      continue;
    }

    if (status === 'successful') {
      if (txn.type === 'credit' && !txn.originalTxnId) {
        totalIncomePaise += amountPaise;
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
    successfulCount,
    pendingCount,
    failedCount,
    totalCount: transactions.length
  };
}

export function queryClientTransactions(transactions = [], filters = {}) {
  const q = String(filters.q || '').trim().toLowerCase();
  const status = filters.status && filters.status !== 'all' ? filters.status : null;
  const type = filters.type && filters.type !== 'all' ? filters.type : null;
  const category = filters.category && filters.category !== 'all' ? filters.category.toLowerCase() : null;
  const bankAccountId = filters.bankAccountId && filters.bankAccountId !== 'all' ? filters.bankAccountId : null;
  const paymentSource = filters.paymentSource && filters.paymentSource !== 'all' ? filters.paymentSource : null;
  const dateFromMs = filters.dateFrom ? Date.parse(`${filters.dateFrom}T00:00:00.000Z`) : null;
  const dateToMs = filters.dateTo ? Date.parse(`${filters.dateTo}T23:59:59.999Z`) : null;
  const minPaise = filters.minAmount !== '' && filters.minAmount != null ? toPaise(filters.minAmount) : null;
  const maxPaise = filters.maxAmount !== '' && filters.maxAmount != null ? toPaise(filters.maxAmount) : null;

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

    const p = typeof txn.amountPaise === 'number' ? txn.amountPaise : toPaise(txn.amount || 0);
    if (minPaise !== null && p < minPaise) return false;
    if (maxPaise !== null && p > maxPaise) return false;

    return true;
  });

  const sortBy = filters.sortBy || 'newest';
  const sorted = [...filtered].sort((a, b) => {
    const aPaise = typeof a.amountPaise === 'number' ? a.amountPaise : toPaise(a.amount || 0);
    const bPaise = typeof b.amountPaise === 'number' ? b.amountPaise : toPaise(b.amount || 0);
    if (sortBy === 'oldest') return Date.parse(a.timestamp) - Date.parse(b.timestamp);
    if (sortBy === 'amount_desc') return bPaise - aPaise;
    if (sortBy === 'amount_asc') return aPaise - bPaise;
    return Date.parse(b.timestamp) - Date.parse(a.timestamp);
  });

  return {
    items: sorted,
    summary: computeClientSummary(sorted)
  };
}

export function sanitizeCsvCell(value) {
  const str = String(value ?? '');
  const neutralized = /^[=+\-@\t\r]/.test(str) ? `'${str}` : str;
  return `"${neutralized.replace(/"/g, '""')}"`;
}

export function exportClientCsv(transactions = []) {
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
    'entity_id',
    'bank_account_id',
    'payment_source',
    'payment_method',
    'utr',
    'original_txn_id',
    'note',
    'simulated'
  ];

  const rows = transactions.map((txn) => {
    const paise = typeof txn.amountPaise === 'number' ? txn.amountPaise : toPaise(txn.amount || 0);
    return [
      txn.txnId,
      txn.profileId,
      txn.timestamp,
      txn.merchant?.name || '',
      txn.merchant?.upiId || '',
      txn.type,
      txn.status,
      fromPaise(paise).toFixed(2),
      paise,
      txn.currency || 'INR',
      txn.category || '',
      txn.entityId || txn.entityType || 'personal',
      txn.bankAccountId || '',
      txn.paymentSource || 'finos',
      txn.paymentMethod || 'UPI',
      txn.utr || '',
      txn.originalTxnId || '',
      txn.note || '',
      'true'
    ]
      .map(sanitizeCsvCell)
      .join(',');
  });

  return [headers.join(','), ...rows].join('\n');
}

export function generateSimulatedReceiptText(txn) {
  const sourceLabel = PAYMENT_SOURCE_META[txn.paymentSource]?.label || txn.paymentSource;
  const lines = [
    '================================================',
    '        FINOS SIMULATED PAYMENT RECEIPT         ',
    '   EDUCATIONAL DEMO ONLY - NO REAL MONEY MOVED  ',
    '================================================',
    `Transaction ID  : ${txn.txnId}`,
    `UTR Reference   : ${txn.utr}`,
    `Status          : ${String(txn.status || '').toUpperCase()} (SIMULATED)`,
    `Type            : ${String(txn.type || '').toUpperCase()}`,
    `Amount          : INR ${formatINR(txn.amount)}`,
    `Counterparty    : ${txn.merchant?.name || 'Counterparty'} (${txn.merchant?.upiId || ''})`,
    `Category        : ${txn.category || 'General'} (${txn.entityId || 'personal'})`,
    `Bank Account    : ${txn.bankAccountLabel || txn.bankAccountId}`,
    `Payment App     : ${sourceLabel}`,
    `Payment Method  : ${txn.paymentMethod || 'UPI'}`,
    `Timestamp (ISO) : ${txn.timestamp}`,
    `Timestamp       : ${formatTxnDateTime(txn.timestamp)}`,
    `Note            : ${txn.note || '-'}`,
    ...(txn.originalTxnId ? [`Original Txn ID : ${txn.originalTxnId}`] : []),
    ...(txn.refundedByTxnId ? [`Refunded By     : ${txn.refundedByTxnId}`] : []),
    '------------------------------------------------',
    'Status History:',
    ...(txn.statusHistory || []).map(
      (h) => `  - ${h.status.toUpperCase()} @ ${h.timestamp} (${h.reason || ''})`
    ),
    '================================================'
  ];
  return lines.join('\n');
}

export function triggerFileDownload(filename, content, mimeType = 'text/plain;charset=utf-8') {
  if (typeof window === 'undefined' || typeof document === 'undefined') return;
  const blob = new Blob([content], { type: mimeType });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
