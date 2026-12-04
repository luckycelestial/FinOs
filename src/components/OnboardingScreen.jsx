import React, { useState } from 'react';
import { ArrowRight, ShieldCheck, Lock, UserCheck, Briefcase } from 'lucide-react';

export default function OnboardingScreen({ onComplete, loading = false }) {
  const [name, setName] = useState('');
  const [occupation, setOccupation] = useState('');
  const [ageGroup, setAgeGroup] = useState('above_18');
  const [businessName, setBusinessName] = useState('');

  const handleSubmit = (e) => {
    e.preventDefault();
    if (!name.trim()) return;
    onComplete({
      name: name.trim(),
      occupation: occupation.trim() || (ageGroup === 'below_18' ? 'Student' : 'Member'),
      ageGroup,
      businessName: businessName.trim() || 'My Business'
    });
  };

  const handleQuickDemo = () => {
    onComplete({
      name: 'Vikram Sharma',
      occupation: 'Product Engineer & Founder',
      ageGroup: 'above_18',
      businessName: 'Kiran Studio & Retail'
    });
  };

  return (
    <div className="oled-flow-screen" style={{ justifyContent: 'center', padding: '1.25rem 1.1rem' }}>
      <div
        style={{
          background: 'linear-gradient(145deg, #002e6e 0%, #004ea8 100%)',
          borderRadius: '16px',
          padding: '1.15rem 1.1rem',
          color: '#ffffff',
          marginBottom: '0.35rem'
        }}
      >
        <div
          style={{
            width: 44,
            height: 44,
            borderRadius: '12px',
            background: '#00b9f1',
            color: '#ffffff',
            fontWeight: 800,
            fontSize: '1.25rem',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            marginBottom: '0.75rem'
          }}
        >
          F
        </div>
        <h1 style={{ fontSize: '1.35rem', fontWeight: 700, letterSpacing: '-0.01em', color: '#ffffff' }}>
          Welcome to FinOS
        </h1>
        <p style={{ fontSize: '0.8rem', color: 'rgba(255, 255, 255, 0.84)', marginTop: '0.25rem', lineHeight: 1.4 }}>
          One unified account for Personal, Savings, Investments, Family &amp; Business.
        </p>
      </div>

      <form onSubmit={handleSubmit} className="finos-profile-form" style={{ gap: '0.75rem' }}>
        <label className="finos-field">
          <span>Full Name</span>
          <input
            type="text"
            className="oled-text-input"
            placeholder="e.g. Vikram Sharma"
            value={name}
            onChange={(e) => setName(e.target.value)}
            required
          />
        </label>

        <label className="finos-field">
          <span>Occupation / Role</span>
          <input
            type="text"
            className="oled-text-input"
            placeholder="e.g. Software Engineer, Student, Store Owner"
            value={occupation}
            onChange={(e) => setOccupation(e.target.value)}
          />
        </label>

        <div className="finos-field">
          <span>Age Group (Fixed on Onboarding)</span>
          <div className="finos-governance-grid">
            <button
              type="button"
              className={`finos-gov-option ${ageGroup === 'above_18' ? 'active' : ''}`}
              onClick={() => setAgeGroup('above_18')}
            >
              <div className="finos-gov-icon">
                <UserCheck size={15} />
              </div>
              <div className="finos-gov-copy">
                <strong>Above 18</strong>
                <span>Full Access</span>
              </div>
            </button>

            <button
              type="button"
              className={`finos-gov-option ${ageGroup === 'below_18' ? 'active' : ''}`}
              onClick={() => setAgeGroup('below_18')}
            >
              <div className="finos-gov-icon">
                <Lock size={15} />
              </div>
              <div className="finos-gov-copy">
                <strong>Below 18</strong>
                <span>Parental Guarded</span>
              </div>
            </button>
          </div>
        </div>

        {ageGroup === 'above_18' && (
          <label className="finos-field">
            <span style={{ display: 'inline-flex', alignItems: 'center', gap: 5 }}>
              <Briefcase size={12} /> Business Name (Optional)
            </span>
            <input
              type="text"
              className="oled-text-input"
              placeholder="e.g. Kiran Studio & Retail"
              value={businessName}
              onChange={(e) => setBusinessName(e.target.value)}
            />
          </label>
        )}

        <button type="submit" className="oled-primary-cta" disabled={loading || !name.trim()}>
          <span>{loading ? 'Setting up workspace...' : 'Enter FinOS'}</span>
          <ArrowRight size={17} />
        </button>

        <button type="button" className="oled-secondary-cta" onClick={handleQuickDemo} disabled={loading}>
          <ShieldCheck size={16} />
          <span>Quick Demo Sign-In (Vikram)</span>
        </button>
      </form>
    </div>
  );
}
