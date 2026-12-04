import React from 'react';
import { 
  X, 
  History, 
  Trash2, 
  RefreshCw, 
  ArrowDownLeft, 
  ArrowUpRight,
  CheckCircle2, 
  ShieldAlert, 
  Receipt 
} from 'lucide-react';
import { formatINR, DEMO_USER } from '../utils/mockData';

export default function TransactionHistoryModal({ 
  isOpen, 
  onClose, 
  transactions, 
  onClearHistory, 
  onResetBalance,
  currentBalance,
  personaLabel = 'Demo',
  initialBalance = DEMO_USER.initialBalance
}) {
  if (!isOpen) return null;

  return (
    <div className="modal-overlay" onClick={onClose}>
      <div className="modal-sheet-container" onClick={(e) => e.stopPropagation()}>
        {/* Modal Header */}
        <div className="modal-header">
          <div className="modal-title-row">
            <History size={20} className="modal-title-icon" />
            <div>
              <h3>{personaLabel} Activity</h3>
              <p className="modal-subtitle">Logged local mock transactions • Not real money</p>
            </div>
          </div>
          <button className="modal-close-btn" onClick={onClose} aria-label="Close modal">
            <X size={20} />
          </button>
        </div>

        {/* Balance Overview Card */}
        <div className="history-balance-card">
          <div className="balance-info-col">
            <span className="balance-sub">{personaLabel} Balance</span>
            <span className="balance-main">₹{formatINR(currentBalance)}</span>
          </div>
          <button 
            className="btn-reset-balance"
            onClick={onResetBalance}
            title={`Reset balance to ₹${formatINR(initialBalance)}`}
          >
            <RefreshCw size={14} />
            <span>Reset Demo Funds</span>
          </button>
        </div>

        {/* Transactions List */}
        <div className="history-list-wrapper">
          {transactions.length === 0 ? (
            <div className="history-empty-state">
              <Receipt size={40} className="empty-icon" />
              <p>No demo payments made yet.</p>
              <span>Scan a QR code or use demo merchants to make a payment.</span>
            </div>
          ) : (
            <div className="transactions-list">
              {transactions.map((item) => {
                const isCredit = item.type === 'credit';
                return (
                <div key={item.txnId} className="history-item-card">
                  <div
                    className="history-item-icon"
                    style={
                      isCredit
                        ? { background: 'rgba(16, 185, 129, 0.16)', color: '#34d399' }
                        : undefined
                    }
                  >
                    {isCredit ? <ArrowDownLeft size={20} /> : <ArrowUpRight size={20} />}
                  </div>
                  <div className="history-item-details">
                    <div className="history-item-title-row">
                      <span className="item-merchant-name">{item.merchant.name}</span>
                      <span
                        className="item-amount-debit"
                        style={isCredit ? { color: '#34d399' } : undefined}
                      >
                        {isCredit ? '+' : '-'}₹{formatINR(item.amount)}
                      </span>
                    </div>
                    <div className="history-item-meta">
                      <span className="item-upi">{item.merchant.upiId}</span>
                      <span className="item-timestamp">{item.timestamp}</span>
                    </div>
                    <div className="history-item-footer">
                      <span className="item-txn-id">ID: {item.txnId}</span>
                      <span className="item-status-pill">Success</span>
                    </div>
                  </div>
                </div>
                );
              })}
            </div>
          )}
        </div>

        {/* Modal Actions */}
        <div className="modal-footer">
          {transactions.length > 0 && (
            <button className="btn-clear-history" onClick={onClearHistory}>
              <Trash2 size={15} />
              <span>Clear History</span>
            </button>
          )}
          <button className="btn btn-primary" onClick={onClose}>
            Close
          </button>
        </div>
      </div>
    </div>
  );
}
