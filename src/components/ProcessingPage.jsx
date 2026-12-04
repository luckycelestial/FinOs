import React, { useState, useEffect, useRef } from 'react';
import { 
  ShieldCheck, 
  Lock, 
  Sparkles, 
  Server, 
  CheckCircle2, 
  Loader2 
} from 'lucide-react';
import { formatINR } from '../utils/mockData';
import DemoDisclaimerBadge from './DemoDisclaimerBadge';

export default function ProcessingPage({ paymentData, onComplete }) {
  const [stage, setStage] = useState(1);
  const hasCompletedRef = useRef(false);
  const onCompleteRef = useRef(onComplete);

  useEffect(() => {
    onCompleteRef.current = onComplete;
  }, [onComplete]);

  useEffect(() => {
    hasCompletedRef.current = false;

    // Progression of mock processing steps
    const timer1 = setTimeout(() => {
      setStage(2);
    }, 700);

    const timer2 = setTimeout(() => {
      setStage(3);
    }, 1400);

    const timer3 = setTimeout(() => {
      if (hasCompletedRef.current) return;
      hasCompletedRef.current = true;
      onCompleteRef.current?.();
    }, 2100);

    return () => {
      clearTimeout(timer1);
      clearTimeout(timer2);
      clearTimeout(timer3);
    };
  }, []);

  return (
    <div className="processing-page-container">
      {/* Top Disclaimer */}
      <DemoDisclaimerBadge compact={true} />

      <div className="processing-content-card">
        {/* Futuristic Orbital Multi-Ring Loader */}
        <div className="orbital-loader-wrapper">
          <div className="loader-ring ring-outer"></div>
          <div className="loader-ring ring-middle"></div>
          <div className="loader-ring ring-inner"></div>
          <div className="loader-center-icon">
            <ShieldCheck size={36} className="loader-shield" />
          </div>
        </div>

        <h2 className="processing-title">Processing Demo Payment...</h2>
        <p className="processing-amount-subtitle">
          Paying <strong>₹{formatINR(paymentData.amount)}</strong> to {paymentData.merchant.name}
        </p>

        {/* Dynamic Status Progress Tracker */}
        <div className="processing-steps-list">
          <div className={`step-item ${stage >= 1 ? 'active' : ''} ${stage > 1 ? 'done' : ''}`}>
            <div className="step-icon-box">
              {stage > 1 ? <CheckCircle2 size={16} className="check-icon" /> : <Loader2 size={16} className="spin-icon" />}
            </div>
            <span className="step-label">Connecting to Mock UPI Switch...</span>
          </div>

          <div className={`step-item ${stage >= 2 ? 'active' : ''} ${stage > 2 ? 'done' : ''}`}>
            <div className="step-icon-box">
              {stage > 2 ? (
                <CheckCircle2 size={16} className="check-icon" />
              ) : stage === 2 ? (
                <Loader2 size={16} className="spin-icon" />
              ) : (
                <div className="pending-dot"></div>
              )}
            </div>
            <span className="step-label">Authorizing Demo PIN & Balance...</span>
          </div>

          <div className={`step-item ${stage >= 3 ? 'active' : ''}`}>
            <div className="step-icon-box">
              {stage >= 3 ? (
                <Loader2 size={16} className="spin-icon" />
              ) : (
                <div className="pending-dot"></div>
              )}
            </div>
            <span className="step-label">Generating UTR & Receipt...</span>
          </div>
        </div>

        {/* Educational Safe Guarantee Card */}
        <div className="processing-safety-note">
          <Lock size={14} />
          <span>Local client-side demo only. No network banking calls made.</span>
        </div>
      </div>
    </div>
  );
}
