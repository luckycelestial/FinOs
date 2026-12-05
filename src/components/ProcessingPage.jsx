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
import { finosApi } from '../services/finosApi';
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
    let cancelled = false;

    async function runPipeline() {
      const minStep = (ms) => new Promise((r) => setTimeout(r, ms));
      await minStep(450);
      if (cancelled) return;
      setStage(2);

      // Verify backend switch / health readiness before settling
      await Promise.all([
        minStep(450),
        finosApi.fetchHealth().catch(() => null)
      ]);
      if (cancelled) return;
      setStage(3);

      await minStep(450);
      if (cancelled || hasCompletedRef.current) return;
      hasCompletedRef.current = true;
      await onCompleteRef.current?.();
    }

    runPipeline();

    return () => {
      cancelled = true;
    };
  }, []);

  return (
    <div className="processing-page-container oled-flow-screen">
      <div className="oled-processing-card">
        <div className="orbital-loader-wrapper">
          <div className="loader-ring ring-outer" />
          <div className="loader-ring ring-middle" />
          <div className="loader-ring ring-inner" />
          <div className="loader-center-icon">
            <ShieldCheck size={34} style={{ color: '#002e6e' }} />
          </div>
        </div>

        <h2 className="processing-title">Processing Payment...</h2>
        <p className="processing-amount-subtitle">
          Paying <strong>₹{formatINR(paymentData.amount)}</strong> to {paymentData.merchant.name}
        </p>

        <div className="processing-steps-list">
          <div className={`step-item ${stage >= 1 ? 'active' : ''} ${stage > 1 ? 'done' : ''}`}>
            <div className="step-icon-box">
              {stage > 1 ? <CheckCircle2 size={16} className="check-icon" /> : <Loader2 size={16} className="spin-icon" />}
            </div>
            <span className="step-label">Connecting to UPI Switch...</span>
          </div>

          <div className={`step-item ${stage >= 2 ? 'active' : ''} ${stage > 2 ? 'done' : ''}`}>
            <div className="step-icon-box">
              {stage > 2 ? (
                <CheckCircle2 size={16} className="check-icon" />
              ) : stage === 2 ? (
                <Loader2 size={16} className="spin-icon" />
              ) : (
                <div className="pending-dot" />
              )}
            </div>
            <span className="step-label">Authorizing UPI PIN &amp; Balance...</span>
          </div>

          <div className={`step-item ${stage >= 3 ? 'active' : ''}`}>
            <div className="step-icon-box">
              {stage >= 3 ? (
                <Loader2 size={16} className="spin-icon" />
              ) : (
                <div className="pending-dot" />
              )}
            </div>
            <span className="step-label">Generating UTR &amp; Receipt...</span>
          </div>
        </div>
      </div>
    </div>
  );
}
