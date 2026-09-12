import React from 'react';
import { AlertTriangle, ShieldCheck } from 'lucide-react';

export default function DemoDisclaimerBadge({ compact = false, variant = 'warning' }) {
  if (compact) {
    return (
      <div className={`demo-disclaimer-compact ${variant}`}>
        <AlertTriangle size={13} className="disclaimer-icon" />
        <span>DEMO PAYMENT • NOT A REAL TRANSACTION</span>
      </div>
    );
  }

  return (
    <div className={`demo-disclaimer-card ${variant}`}>
      <div className="demo-disclaimer-header">
        <AlertTriangle size={16} className="disclaimer-icon" />
        <span className="disclaimer-title">DEMO PAYMENT SIMULATION</span>
      </div>
      <p className="demo-disclaimer-text">
        This is an educational mock demonstration. <strong>No real money is transferred</strong> and no bank/UPI gateway is contacted.
      </p>
    </div>
  );
}
