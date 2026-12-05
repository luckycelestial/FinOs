import React, { useState, useMemo, useEffect } from 'react';
import {
  X,
  History,
  Trash2,
  RefreshCw,
  ArrowDownLeft,
  ArrowUpRight,
  ArrowLeftRight,
  Receipt,
  Search,
  SlidersHorizontal,
  Download,
  FileSpreadsheet,
  ArrowLeft,
  Check,
  Clock,
  AlertCircle,
  RotateCcw,
  Tag
} from 'lucide-react';
import { formatINR, DEMO_USER } from '../utils/mockData';
import { fromPaise } from '../utils/money';
import {
  PAYMENT_SOURCE_META,
  STATUS_META,
  BANK_ACCOUNTS_BY_PROFILE,
  formatTxnDateTime,
  getDateGroupLabel,
  queryClientTransactions,
  exportClientCsv,
  generateSimulatedReceiptText,
  triggerFileDownload
} from '../utils/transactionModel';

const CATEGORY_OPTIONS = [
  'Food',
  'Cafeteria',
  'Travel',
  'Fuel',
  'Metro',
  'Bill Split Settlement',
  'Groceries',
  'Household Utility',
  'Monthly Rent',
  'EMI Repayment',
  'Subscription',
  'Books',
  'Snacks',
  'Inventory',
  'Sales',
  'Pocket Money',
  'Allowance',
  'Salary',
  'Savings Goal',
  'Investment',
  'Uncategorized',
  'General'
];

const DEFAULT_FILTERS = {
  q: '',
  status: 'all',
  type: 'all',
  category: 'all',
  bankAccountId: 'all',
  paymentSource: 'all',
  dateFrom: '',
  dateTo: '',
  minAmount: '',
  maxAmount: '',
  sortBy: 'newest'
};

export default function TransactionHistoryModal({
  isOpen,
  onClose,
  transactions = [],
  onClearHistory,
  onResetBalance,
  onUpdateTransaction,
  onTransitionStatus,
  onRefundTransaction,
  onSimulatePendingTxn,
  currentBalance,
  profileId = 'student_hostel',
  personaLabel = 'Demo',
  initialBalance = DEMO_USER.initialBalance,
  loading = false,
  error = null
}) {
  const [filters, setFilters] = useState(DEFAULT_FILTERS);
  const [showFilters, setShowFilters] = useState(false);
  const [visibleCount, setVisibleCount] = useState(10);
  const [selectedTxnId, setSelectedTxnId] = useState(null);

  // Detail view edit state
  const [editingDetails, setEditingDetails] = useState(false);
  const [draftNote, setDraftNote] = useState('');
  const [draftCategory, setDraftCategory] = useState('General');
  const [draftEntity, setDraftEntity] = useState('personal');
  const [actionBusy, setActionBusy] = useState(false);

  // Reset modal transient states when switching profile or closing
  useEffect(() => {
    setSelectedTxnId(null);
    setEditingDetails(false);
    setVisibleCount(10);
    setFilters(DEFAULT_FILTERS);
  }, [profileId, isOpen]);

  const { items: filteredItems, summary } = useMemo(
    () => queryClientTransactions(transactions, filters),
    [transactions, filters]
  );

  const facets = useMemo(() => {
    const categories = [...new Set(transactions.map((t) => t.category).filter(Boolean))].sort();
    const bankAccounts = BANK_ACCOUNTS_BY_PROFILE[profileId] || [];
    const extraBanks = transactions
      .filter((t) => t.bankAccountId && !bankAccounts.some((b) => b.bankAccountId === t.bankAccountId))
      .map((t) => ({ bankAccountId: t.bankAccountId, label: t.bankAccountLabel || t.bankAccountId }));
    return {
      categories,
      bankAccounts: [...bankAccounts, ...extraBanks]
    };
  }, [transactions, profileId]);

  const visibleItems = filteredItems.slice(0, visibleCount);
  const hasMore = visibleItems.length < filteredItems.length;

  // Group visible items by date label
  const groupedItems = useMemo(() => {
    const groups = [];
    const groupMap = new Map();
    for (const item of visibleItems) {
      const label = getDateGroupLabel(item.timestamp);
      if (!groupMap.has(label)) {
        const g = { label, items: [] };
        groupMap.set(label, g);
        groups.push(g);
      }
      groupMap.get(label).items.push(item);
    }
    return groups;
  }, [visibleItems]);

  const selectedTxn = useMemo(
    () => transactions.find((t) => t.txnId === selectedTxnId) || null,
    [transactions, selectedTxnId]
  );

  if (!isOpen) return null;

  const activeFilterCount = [
    filters.status !== 'all',
    filters.type !== 'all',
    filters.category !== 'all',
    filters.bankAccountId !== 'all',
    filters.paymentSource !== 'all',
    Boolean(filters.dateFrom),
    Boolean(filters.dateTo),
    filters.minAmount !== '',
    filters.maxAmount !== '',
    filters.sortBy !== 'newest'
  ].filter(Boolean).length;

  const openTxnDetail = (item) => {
    setSelectedTxnId(item.txnId);
    setEditingDetails(false);
    setDraftNote(item.note || '');
    setDraftCategory(item.category || 'General');
    setDraftEntity(item.entityId || item.entityType || 'personal');
  };

  const handleSaveEdits = async () => {
    if (!selectedTxn || !onUpdateTransaction) return;
    setActionBusy(true);
    try {
      await onUpdateTransaction(selectedTxn, {
        note: draftNote,
        category: draftCategory,
        entityId: draftEntity
      });
      setEditingDetails(false);
    } finally {
      setActionBusy(false);
    }
  };

  const handleStatusChange = async (nextStatus) => {
    if (!selectedTxn || !onTransitionStatus) return;
    setActionBusy(true);
    try {
      await onTransitionStatus(selectedTxn, nextStatus);
    } finally {
      setActionBusy(false);
    }
  };

  const handleRefund = async () => {
    if (!selectedTxn || !onRefundTransaction) return;
    setActionBusy(true);
    try {
      await onRefundTransaction(selectedTxn);
    } finally {
      setActionBusy(false);
    }
  };

  const handleExportCsv = () => {
    const csv = exportClientCsv(filteredItems);
    triggerFileDownload(
      `finos-${profileId}-transactions.csv`,
      csv,
      'text/csv;charset=utf-8'
    );
  };

  const handleDownloadReceipt = (txn) => {
    const text = generateSimulatedReceiptText(txn);
    triggerFileDownload(`finos-receipt-${txn.txnId}.txt`, text);
  };

  // =========================================================================
  // Detailed Transaction View
  // =========================================================================
  if (selectedTxn) {
    const statusInfo = STATUS_META[selectedTxn.status] || STATUS_META.successful;
    const sourceLabel = PAYMENT_SOURCE_META[selectedTxn.paymentSource]?.label || selectedTxn.paymentSource;
    const isCredit = selectedTxn.type === 'credit';
    const isTransfer = selectedTxn.type === 'internal_transfer';

    return (
      <div className="modal-overlay" onClick={onClose}>
        <div className="modal-sheet-container" style={{ maxWidth: 480 }} onClick={(e) => e.stopPropagation()}>
          <div className="modal-header">
            <div className="modal-title-row">
              <button
                type="button"
                className="back-btn"
                style={{ width: 32, height: 32 }}
                onClick={() => setSelectedTxnId(null)}
                aria-label="Back to transaction list"
              >
                <ArrowLeft size={17} />
              </button>
              <div>
                <h3>Transaction Details</h3>
                <p className="modal-subtitle">Simulated Record • No Real Money</p>
              </div>
            </div>
            <button type="button" className="modal-close-btn" onClick={onClose} aria-label="Close modal">
              <X size={20} />
            </button>
          </div>

          <div style={{ flex: 1, overflowY: 'auto', display: 'flex', flexDirection: 'column', gap: '0.75rem' }}>
            {/* Amount & Status Card */}
            <div className="finos-sub-item" style={{ textAlign: 'center', padding: '0.9rem' }}>
              <div style={{ fontSize: '0.84rem', fontWeight: 700, color: 'var(--finos-text)' }}>
                {selectedTxn.merchant?.name || 'Counterparty'}
              </div>
              <div className="finos-item-meta" style={{ marginBottom: 6 }}>
                {selectedTxn.merchant?.upiId}
              </div>
              <div
                style={{
                  fontFamily: 'var(--font-display)',
                  fontSize: '1.65rem',
                  fontWeight: 700,
                  fontVariantNumeric: 'tabular-nums',
                  color: isCredit ? 'var(--semantic-success)' : isTransfer ? 'var(--brand-primary)' : 'var(--finos-text)'
                }}
              >
                {isCredit ? '+' : ''}₹{formatINR(selectedTxn.amount)}
              </div>
              <div
                style={{
                  display: 'inline-block',
                  marginTop: 6,
                  padding: '0.2rem 0.6rem',
                  borderRadius: '6px',
                  fontSize: '0.7rem',
                  fontWeight: 700,
                  textTransform: 'uppercase',
                  background: statusInfo.bg,
                  color: statusInfo.color
                }}
              >
                {statusInfo.label} · Simulated
              </div>
            </div>

            {/* Metadata Fields */}
            <div className="finos-sub-item" style={{ display: 'flex', flexDirection: 'column', gap: '0.45rem' }}>
              <div className="finos-row-between">
                <span className="finos-item-meta">Transaction ID</span>
                <span className="mono-text" style={{ fontSize: '0.7rem', color: 'var(--finos-text)' }}>{selectedTxn.txnId}</span>
              </div>
              <div className="finos-row-between">
                <span className="finos-item-meta">UTR Reference</span>
                <span className="mono-text" style={{ fontSize: '0.7rem', color: 'var(--finos-text)' }}>{selectedTxn.utr}</span>
              </div>
              <div className="finos-row-between">
                <span className="finos-item-meta">Date &amp; Time</span>
                <span className="finos-item-meta" style={{ color: 'var(--finos-text)' }}>{formatTxnDateTime(selectedTxn.timestamp)}</span>
              </div>
              <div className="finos-row-between">
                <span className="finos-item-meta">Bank Account</span>
                <span className="finos-item-meta" style={{ color: 'var(--finos-text)' }}>{selectedTxn.bankAccountLabel}</span>
              </div>
              <div className="finos-row-between">
                <span className="finos-item-meta">Payment Source</span>
                <span className="finos-item-meta" style={{ color: 'var(--finos-text)' }}>
                  {sourceLabel} ({selectedTxn.paymentMethod || 'UPI'})
                </span>
              </div>
              <div className="finos-row-between">
                <span className="finos-item-meta">Category &amp; Entity</span>
                <span className="finos-item-meta" style={{ color: 'var(--finos-text)' }}>
                  {selectedTxn.category} · {selectedTxn.entityId || 'personal'}
                </span>
              </div>
              {selectedTxn.categoryDecision?.reasonDetail && (
                <div className="finos-row-between">
                  <span className="finos-item-meta">Classification Basis</span>
                  <span className="finos-item-meta" style={{ color: 'var(--finos-text-muted)', textAlign: 'right', maxWidth: '65%' }}>
                    {selectedTxn.categoryDecision.reasonDetail}
                  </span>
                </div>
              )}
              {(selectedTxn.category === 'Uncategorized' || selectedTxn.categoryDecision?.needsUserInput) && (
                <div
                  style={{
                    fontSize: '0.68rem',
                    color: '#f59e0b',
                    padding: '0.3rem 0.5rem',
                    borderRadius: '6px',
                    background: 'rgba(245, 158, 11, 0.1)'
                  }}
                >
                  Needs confirmation: use &ldquo;Edit Note / Category&rdquo; to categorize and teach future predictions.
                </div>
              )}
              <div className="finos-row-between">
                <span className="finos-item-meta">User Note</span>
                <span className="finos-item-meta" style={{ color: 'var(--finos-text-muted)' }}>
                  {selectedTxn.note || '—'}
                </span>
              </div>
              {selectedTxn.originalTxnId && (
                <div className="finos-row-between">
                  <span className="finos-item-meta">Original Txn Ref</span>
                  <span className="mono-text" style={{ fontSize: '0.68rem', color: 'var(--brand-primary)' }}>
                    {selectedTxn.originalTxnId}
                  </span>
                </div>
              )}
              {selectedTxn.refundedByTxnId && (
                <div className="finos-row-between">
                  <span className="finos-item-meta">Refund Txn Ref</span>
                  <span className="mono-text" style={{ fontSize: '0.68rem', color: 'var(--brand-primary)' }}>
                    {selectedTxn.refundedByTxnId}
                  </span>
                </div>
              )}
            </div>

            {/* Edit Note & Category Form (Preserves amount & UTR) */}
            {editingDetails ? (
              <div className="finos-sub-item" style={{ display: 'flex', flexDirection: 'column', gap: '0.45rem' }}>
                <div className="finos-item-title" style={{ fontSize: '0.78rem' }}>Edit Note &amp; Category</div>
                <input
                  type="text"
                  className="form-input"
                  value={draftNote}
                  onChange={(e) => setDraftNote(e.target.value)}
                  placeholder="Transaction note..."
                  maxLength={120}
                  style={{ padding: '0.45rem 0.65rem', fontSize: '0.76rem' }}
                />
                <div style={{ display: 'flex', gap: '0.4rem' }}>
                  <select
                    value={draftCategory}
                    onChange={(e) => setDraftCategory(e.target.value)}
                    style={{
                      flex: 1,
                      background: 'var(--bg-card)',
                      color: 'var(--finos-text)',
                      border: '1px solid var(--finos-border-strong)',
                      borderRadius: '8px',
                      padding: '0.4rem',
                      fontSize: '0.74rem'
                    }}
                  >
                    {CATEGORY_OPTIONS.map((c) => (
                      <option key={c} value={c}>{c}</option>
                    ))}
                  </select>
                  <select
                    value={draftEntity}
                    onChange={(e) => setDraftEntity(e.target.value)}
                    style={{
                      background: 'var(--bg-card)',
                      color: 'var(--finos-text)',
                      border: '1px solid var(--finos-border-strong)',
                      borderRadius: '8px',
                      padding: '0.4rem',
                      fontSize: '0.74rem'
                    }}
                  >
                    <option value="personal">Personal</option>
                    <option value="business">Business</option>
                    <option value="internal_transfer">Internal Transfer</option>
                  </select>
                </div>
                <div style={{ display: 'flex', gap: '0.45rem', justifyContent: 'flex-end' }}>
                  <button type="button" className="finos-action-pill" onClick={() => setEditingDetails(false)}>
                    Cancel
                  </button>
                  <button
                    type="button"
                    className="finos-action-pill approve"
                    disabled={actionBusy}
                    onClick={handleSaveEdits}
                  >
                    <Check size={12} /> Save Changes
                  </button>
                </div>
              </div>
            ) : (
              <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.45rem' }}>
                <button
                  type="button"
                  className="finos-action-pill"
                  onClick={() => setEditingDetails(true)}
                >
                  <Tag size={12} /> Edit Note / Category
                </button>
                <button
                  type="button"
                  className="finos-action-pill"
                  onClick={() => handleDownloadReceipt(selectedTxn)}
                >
                  <Download size={12} /> Download Simulated Receipt
                </button>

                {selectedTxn.status === 'pending' && onTransitionStatus && (
                  <>
                    <button
                      type="button"
                      className="finos-action-pill approve"
                      disabled={actionBusy}
                      onClick={() => handleStatusChange('successful')}
                    >
                      <Check size={12} /> Settle Pending (Successful)
                    </button>
                    <button
                      type="button"
                      className="finos-action-pill decline"
                      disabled={actionBusy}
                      onClick={() => handleStatusChange('failed')}
                    >
                      <AlertCircle size={12} /> Mark Failed
                    </button>
                  </>
                )}

                {selectedTxn.status === 'successful' &&
                  selectedTxn.type === 'debit' &&
                  !selectedTxn.refundedByTxnId &&
                  onRefundTransaction && (
                    <button
                      type="button"
                      className="finos-action-pill"
                      disabled={actionBusy}
                      onClick={handleRefund}
                    >
                      <RotateCcw size={12} /> Simulate Refund
                    </button>
                  )}
              </div>
            )}

            {/* Status History Timeline */}
            <div className="finos-sub-item">
              <div className="finos-item-title" style={{ fontSize: '0.76rem', marginBottom: 6 }}>
                Status History
              </div>
              <div style={{ display: 'flex', flexDirection: 'column', gap: '0.35rem' }}>
                {(selectedTxn.statusHistory || []).map((entry, idx) => (
                  <div key={`${entry.status}-${idx}`} className="finos-row-between">
                    <span className="finos-item-meta" style={{ color: 'var(--finos-text)' }}>
                      {String(entry.status).toUpperCase()} — {entry.reason || 'Recorded'}
                    </span>
                    <span className="finos-item-meta" style={{ fontSize: '0.64rem' }}>
                      {formatTxnDateTime(entry.timestamp)}
                    </span>
                  </div>
                ))}
              </div>
            </div>
          </div>
        </div>
      </div>
    );
  }

  // =========================================================================
  // Unified Transaction History List View
  // =========================================================================
  return (
    <div className="modal-overlay" onClick={onClose}>
      <div className="modal-sheet-container" style={{ maxWidth: 510, maxHeight: '90vh' }} onClick={(e) => e.stopPropagation()}>
        <div className="modal-header" style={{ marginBottom: '0.65rem' }}>
          <div className="modal-title-row">
            <History size={20} className="modal-title-icon" />
            <div>
              <h3>{personaLabel} Activity</h3>
              <p className="modal-subtitle">Unified simulated ledger • Filter, inspect &amp; export</p>
            </div>
          </div>
          <button className="modal-close-btn" onClick={onClose} aria-label="Close modal">
            <X size={20} />
          </button>
        </div>

        {/* Balance Overview Card */}
        <div className="history-balance-card" style={{ marginBottom: '0.65rem' }}>
          <div className="balance-info-col">
            <span className="balance-sub">{personaLabel} Balance</span>
            <span className="balance-main">₹{formatINR(currentBalance)}</span>
          </div>
          <div style={{ display: 'flex', gap: '0.4rem' }}>
            {onSimulatePendingTxn && (
              <button
                type="button"
                className="btn-reset-balance"
                onClick={onSimulatePendingTxn}
                title="Create a demo pending payment to test status resolution"
              >
                <Clock size={13} />
                <span>+ Pending</span>
              </button>
            )}
            <button
              type="button"
              className="btn-reset-balance"
              onClick={onResetBalance}
              title={`Reset balance to ₹${formatINR(initialBalance)}`}
            >
              <RefreshCw size={13} />
              <span>Reset</span>
            </button>
          </div>
        </div>

        {/* Calculated Summary from Selected Filters */}
        <div
          style={{
            display: 'grid',
            gridTemplateColumns: 'repeat(3, 1fr)',
            gap: '0.4rem',
            marginBottom: '0.45rem'
          }}
        >
          <div className="finos-sub-item" style={{ padding: '0.45rem 0.55rem' }}>
            <div className="finos-item-meta" style={{ fontSize: '0.62rem' }}>Income</div>
            <div className="finos-item-amount" style={{ fontSize: '0.76rem', color: 'var(--semantic-success)' }}>
              +₹{formatINR(fromPaise(summary.totalIncomePaise))}
            </div>
          </div>
          <div className="finos-sub-item" style={{ padding: '0.45rem 0.55rem' }}>
            <div className="finos-item-meta" style={{ fontSize: '0.62rem' }}>Expenses</div>
            <div className="finos-item-amount" style={{ fontSize: '0.76rem' }}>
              -₹{formatINR(fromPaise(summary.totalExpensesPaise))}
            </div>
          </div>
          <div className="finos-sub-item" style={{ padding: '0.45rem 0.55rem' }}>
            <div className="finos-item-meta" style={{ fontSize: '0.62rem' }}>Net Cash Flow</div>
            <div
              className="finos-item-amount"
              style={{
                fontSize: '0.76rem',
                color: summary.netCashFlowPaise >= 0 ? 'var(--semantic-success)' : 'var(--brand-secondary)'
              }}
            >
              {summary.netCashFlowPaise >= 0 ? '+' : '-'}₹
              {formatINR(fromPaise(Math.abs(summary.netCashFlowPaise)))}
            </div>
          </div>
        </div>

        <div
          style={{
            display: 'flex',
            justifyContent: 'space-between',
            fontSize: '0.66rem',
            color: 'var(--finos-text-muted)',
            marginBottom: '0.6rem',
            padding: '0 2px'
          }}
        >
          <span>Success: {summary.successfulCount}</span>
          <span>Pending: {summary.pendingCount}</span>
          <span>Failed: {summary.failedCount}</span>
          <span>Refunded: ₹{formatINR(fromPaise(summary.refundTotalsPaise))}</span>
        </div>

        {/* Search & Filter Controls */}
        <div style={{ display: 'flex', gap: '0.45rem', marginBottom: '0.55rem' }}>
          <div
            style={{
              flex: 1,
              display: 'flex',
              alignItems: 'center',
              gap: '0.45rem',
              background: 'var(--bg-input)',
              border: '1px solid var(--finos-border)',
              borderRadius: '10px',
              padding: '0 0.65rem'
            }}
          >
            <Search size={14} style={{ color: 'var(--finos-text-muted)' }} />
            <input
              type="text"
              placeholder="Search merchant, ID, UTR or note..."
              value={filters.q}
              onChange={(e) => setFilters((f) => ({ ...f, q: e.target.value }))}
              style={{
                flex: 1,
                background: 'transparent',
                border: 'none',
                outline: 'none',
                color: 'var(--finos-text)',
                fontSize: '0.76rem',
                padding: '0.48rem 0'
              }}
            />
          </div>

          <button
            type="button"
            className={`finos-action-pill ${showFilters || activeFilterCount > 0 ? 'approve' : ''}`}
            onClick={() => setShowFilters((s) => !s)}
          >
            <SlidersHorizontal size={13} />
            <span>Filters{activeFilterCount > 0 ? ` (${activeFilterCount})` : ''}</span>
          </button>
        </div>

        {/* Expandable Multi-Filter Drawer */}
        {showFilters && (
          <div
            className="finos-sub-item"
            style={{
              marginBottom: '0.6rem',
              display: 'grid',
              gridTemplateColumns: '1fr 1fr',
              gap: '0.4rem'
            }}
          >
            <select
              aria-label="Filter by status"
              value={filters.status}
              onChange={(e) => setFilters((f) => ({ ...f, status: e.target.value }))}
              style={{ background: 'var(--bg-card)', color: 'var(--finos-text)', border: '1px solid var(--finos-border-strong)', borderRadius: '7px', padding: '0.36rem', fontSize: '0.72rem' }}
            >
              <option value="all">All Statuses</option>
              <option value="successful">Successful</option>
              <option value="pending">Pending</option>
              <option value="failed">Failed</option>
              <option value="refunded">Refunded</option>
              <option value="reversed">Reversed</option>
              <option value="cancelled">Cancelled</option>
            </select>

            <select
              aria-label="Filter by type"
              value={filters.type}
              onChange={(e) => setFilters((f) => ({ ...f, type: e.target.value }))}
              style={{ background: 'var(--bg-card)', color: 'var(--finos-text)', border: '1px solid var(--finos-border-strong)', borderRadius: '7px', padding: '0.36rem', fontSize: '0.72rem' }}
            >
              <option value="all">All Types</option>
              <option value="debit">Debit</option>
              <option value="credit">Credit</option>
              <option value="internal_transfer">Internal Transfer</option>
            </select>

            <select
              aria-label="Filter by payment source"
              value={filters.paymentSource}
              onChange={(e) => setFilters((f) => ({ ...f, paymentSource: e.target.value }))}
              style={{ background: 'var(--bg-card)', color: 'var(--finos-text)', border: '1px solid var(--finos-border-strong)', borderRadius: '7px', padding: '0.36rem', fontSize: '0.72rem' }}
            >
              <option value="all">All Payment Apps</option>
              <option value="finos">FinOS</option>
              <option value="google_pay">Google Pay</option>
              <option value="phonepe">PhonePe</option>
              <option value="paytm">Paytm</option>
              <option value="other">Other</option>
            </select>

            <select
              aria-label="Filter by bank account"
              value={filters.bankAccountId}
              onChange={(e) => setFilters((f) => ({ ...f, bankAccountId: e.target.value }))}
              style={{ background: 'var(--bg-card)', color: 'var(--finos-text)', border: '1px solid var(--finos-border-strong)', borderRadius: '7px', padding: '0.36rem', fontSize: '0.72rem' }}
            >
              <option value="all">All Bank Accounts</option>
              {facets.bankAccounts.map((b) => (
                <option key={b.bankAccountId} value={b.bankAccountId}>
                  {b.label}
                </option>
              ))}
            </select>

            <select
              aria-label="Filter by category"
              value={filters.category}
              onChange={(e) => setFilters((f) => ({ ...f, category: e.target.value }))}
              style={{ background: 'var(--bg-card)', color: 'var(--finos-text)', border: '1px solid var(--finos-border-strong)', borderRadius: '7px', padding: '0.36rem', fontSize: '0.72rem' }}
            >
              <option value="all">All Categories</option>
              {facets.categories.map((cat) => (
                <option key={cat} value={cat}>{cat}</option>
              ))}
            </select>

            <select
              aria-label="Sort transactions"
              value={filters.sortBy}
              onChange={(e) => setFilters((f) => ({ ...f, sortBy: e.target.value }))}
              style={{ background: 'var(--bg-card)', color: 'var(--finos-text)', border: '1px solid var(--finos-border-strong)', borderRadius: '7px', padding: '0.36rem', fontSize: '0.72rem' }}
            >
              <option value="newest">Sort: Newest First</option>
              <option value="oldest">Sort: Oldest First</option>
              <option value="amount_desc">Sort: Highest Amount</option>
              <option value="amount_asc">Sort: Lowest Amount</option>
            </select>

            <input
              type="date"
              aria-label="Date from"
              value={filters.dateFrom}
              onChange={(e) => setFilters((f) => ({ ...f, dateFrom: e.target.value }))}
              style={{ background: 'var(--bg-card)', color: 'var(--finos-text)', border: '1px solid var(--finos-border-strong)', borderRadius: '7px', padding: '0.32rem', fontSize: '0.7rem' }}
            />
            <input
              type="date"
              aria-label="Date to"
              value={filters.dateTo}
              onChange={(e) => setFilters((f) => ({ ...f, dateTo: e.target.value }))}
              style={{ background: 'var(--bg-card)', color: 'var(--finos-text)', border: '1px solid var(--finos-border-strong)', borderRadius: '7px', padding: '0.32rem', fontSize: '0.7rem' }}
            />

            <input
              type="number"
              placeholder="Min ₹"
              value={filters.minAmount}
              onChange={(e) => setFilters((f) => ({ ...f, minAmount: e.target.value }))}
              style={{ background: 'var(--bg-card)', color: 'var(--finos-text)', border: '1px solid var(--finos-border-strong)', borderRadius: '7px', padding: '0.32rem', fontSize: '0.72rem' }}
            />
            <input
              type="number"
              placeholder="Max ₹"
              value={filters.maxAmount}
              onChange={(e) => setFilters((f) => ({ ...f, maxAmount: e.target.value }))}
              style={{ background: 'var(--bg-card)', color: 'var(--finos-text)', border: '1px solid var(--finos-border-strong)', borderRadius: '7px', padding: '0.32rem', fontSize: '0.72rem' }}
            />

            {activeFilterCount > 0 && (
              <button
                type="button"
                className="finos-text-link"
                style={{ gridColumn: 'span 2', textAlign: 'right' }}
                onClick={() => setFilters(DEFAULT_FILTERS)}
              >
                Reset All Filters
              </button>
            )}
          </div>
        )}

        {/* Transactions List */}
        <div className="history-list-wrapper">
          {loading ? (
            <div className="history-empty-state">
              <p>Loading transaction history...</p>
            </div>
          ) : error ? (
            <div className="history-empty-state">
              <AlertCircle size={32} style={{ color: '#f87171', marginBottom: 6 }} />
              <p>{error}</p>
            </div>
          ) : filteredItems.length === 0 ? (
            <div className="history-empty-state">
              <Receipt size={40} className="empty-icon" />
              <p>No matching transactions found.</p>
              <span>Try clearing search filters or complete a simulated payment.</span>
            </div>
          ) : (
            <div className="transactions-list" style={{ gap: '0.65rem' }}>
              {groupedItems.map((group) => (
                <div key={group.label} style={{ display: 'flex', flexDirection: 'column', gap: '0.4rem' }}>
                  <div style={{ fontSize: '0.68rem', fontWeight: 700, color: '#64748b', textTransform: 'uppercase', letterSpacing: '0.04em' }}>
                    {group.label}
                  </div>
                  {group.items.map((item) => {
                    const isCredit = item.type === 'credit';
                    const isTransfer = item.type === 'internal_transfer';
                    const statusInfo = STATUS_META[item.status] || STATUS_META.successful;
                    const sourceLabel = PAYMENT_SOURCE_META[item.paymentSource]?.label || item.paymentSource;

                    return (
                      <button
                        key={item.txnId}
                        type="button"
                        onClick={() => openTxnDetail(item)}
                        className="history-item-card"
                        style={{ width: '100%', textAlign: 'left', cursor: 'pointer' }}
                      >
                        <div
                          className="history-item-icon"
                          style={
                            isCredit
                              ? { background: 'var(--surface-success-bg)', color: 'var(--surface-success-text)' }
                              : isTransfer
                                ? { background: 'var(--surface-info-bg)', color: 'var(--surface-info-text)' }
                                : undefined
                          }
                        >
                          {isCredit ? (
                            <ArrowDownLeft size={18} />
                          ) : isTransfer ? (
                            <ArrowLeftRight size={18} />
                          ) : (
                            <ArrowUpRight size={18} />
                          )}
                        </div>
                        <div className="history-item-details">
                          <div className="history-item-title-row">
                            <span className="item-merchant-name">{item.merchant?.name || 'Counterparty'}</span>
                            <span
                              className="item-amount-debit"
                              style={{
                                color: isCredit ? 'var(--semantic-success)' : isTransfer ? 'var(--brand-primary)' : 'var(--finos-text)'
                              }}
                            >
                              {isCredit ? '+' : ''}₹{formatINR(item.amount)}
                            </span>
                          </div>
                          <div className="history-item-meta">
                            <span className="item-upi">
                              {sourceLabel} · {item.category}
                            </span>
                            <span className="item-timestamp">{formatTxnDateTime(item.timestamp)}</span>
                          </div>
                          <div className="history-item-footer">
                            <span className="item-txn-id">{item.bankAccountLabel}</span>
                            <span
                              style={{
                                fontSize: '0.64rem',
                                fontWeight: 700,
                                color: statusInfo.color,
                                textTransform: 'uppercase'
                              }}
                            >
                              {statusInfo.label}
                            </span>
                          </div>
                        </div>
                      </button>
                    );
                  })}
                </div>
              ))}

              {hasMore && (
                <button
                  type="button"
                  className="btn btn-secondary"
                  onClick={() => setVisibleCount((c) => c + 10)}
                >
                  Show More ({filteredItems.length - visibleItems.length} remaining)
                </button>
              )}
            </div>
          )}
        </div>

        {/* Modal Actions */}
        <div className="modal-footer">
          {filteredItems.length > 0 && (
            <button type="button" className="finos-action-pill" onClick={handleExportCsv}>
              <FileSpreadsheet size={14} />
              <span>Export CSV ({filteredItems.length})</span>
            </button>
          )}
          {transactions.length > 0 && (
            <button type="button" className="btn-clear-history" onClick={onClearHistory}>
              <Trash2 size={14} />
              <span>Clear</span>
            </button>
          )}
          <button type="button" className="btn btn-primary" style={{ flex: 1 }} onClick={onClose}>
            Close
          </button>
        </div>
      </div>
    </div>
  );
}
