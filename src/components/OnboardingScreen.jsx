import React, { useState } from 'react';
import { ArrowRight, ShieldCheck, Lock, UserCheck, LogIn } from 'lucide-react';

export default function OnboardingScreen({ onComplete, loading = false, authError = '' }) {
  const [mode, setMode] = useState('register'); // 'register' | 'login'
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [name, setName] = useState('');
  const [occupation, setOccupation] = useState('');
  const [ageGroup, setAgeGroup] = useState('above_18');

  const handleSubmit = (e) => {
    e.preventDefault();
    if (mode === 'login') {
      if (!email.trim() || !password) return;
      onComplete({
        mode: 'login',
        email: email.trim(),
        password
      });
      return;
    }

    if (!name.trim() || !email.trim() || password.length < 8) return;
    onComplete({
      mode: 'register',
      email: email.trim(),
      password,
      name: name.trim(),
      occupation: occupation.trim() || (ageGroup === 'below_18' ? 'Student' : 'Member'),
      ageGroup
    });
  };

  const handleQuickDemo = () => {
    onComplete({
      mode: 'demo',
      profileId: 'professional',
      name: 'Arjun (Demo)',
      occupation: 'Product Engineer',
      ageGroup: 'above_18',
      businessName: 'Demo Workspace'
    });
  };

  return (
    <div className="oled-flow-screen" style={{ justifyContent: 'center', padding: '1.15rem 1.1rem' }}>
      <div
        style={{
          background: 'linear-gradient(145deg, #002e6e 0%, #004ea8 100%)',
          borderRadius: '16px',
          padding: '1.05rem 1.1rem',
          color: '#ffffff',
          marginBottom: '0.35rem'
        }}
      >
        <div
          style={{
            width: 40,
            height: 40,
            borderRadius: '12px',
            background: '#00b9f1',
            color: '#ffffff',
            fontWeight: 800,
            fontSize: '1.2rem',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            marginBottom: '0.6rem'
          }}
        >
          F
        </div>
        <h1 style={{ fontSize: '1.3rem', fontWeight: 700, letterSpacing: '-0.01em', color: '#ffffff' }}>
          Welcome to FinOS
        </h1>
        <p style={{ fontSize: '0.78rem', color: 'rgba(255, 255, 255, 0.84)', marginTop: '0.2rem', lineHeight: 1.4 }}>
          Argon2id-secured personal, family &amp; business workspaces with PostgreSQL RLS.
        </p>
      </div>

      <div className="oled-segmented-tabs" style={{ marginBottom: '0.35rem' }}>
        <button
          type="button"
          className={`oled-seg-tab ${mode === 'register' ? 'active' : ''}`}
          onClick={() => setMode('register')}
        >
          Create Account
        </button>
        <button
          type="button"
          className={`oled-seg-tab ${mode === 'login' ? 'active' : ''}`}
          onClick={() => setMode('login')}
        >
          Sign In
        </button>
      </div>

      {authError && (
        <div
          className="finos-sub-item"
          style={{
            background: 'var(--surface-danger-bg)',
            borderColor: 'var(--surface-danger-border)',
            color: 'var(--surface-danger-text)',
            fontSize: '0.78rem',
            padding: '0.5rem 0.7rem'
          }}
        >
          {authError}
        </div>
      )}

      <form onSubmit={handleSubmit} className="finos-profile-form" style={{ gap: '0.65rem' }}>
        <label className="finos-field">
          <span>Email</span>
          <input
            type="email"
            className="oled-text-input"
            placeholder="you@example.com"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            required
          />
        </label>

        <label className="finos-field">
          <span>Password {mode === 'register' ? '(min 8 chars)' : ''}</span>
          <input
            type="password"
            className="oled-text-input"
            placeholder="••••••••"
            minLength={mode === 'register' ? 8 : 1}
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            required
          />
        </label>

        {mode === 'register' && (
          <>
            <label className="finos-field">
              <span>Full Name</span>
              <input
                type="text"
                className="oled-text-input"
                placeholder="e.g. Aarav, Vikram, Velraj"
                value={name}
                onChange={(e) => setName(e.target.value)}
                required
              />
            </label>

            <label className="finos-field">
              <span>Occupation / Role (optional)</span>
              <input
                type="text"
                className="oled-text-input"
                placeholder="e.g. Software Engineer, Retail Founder"
                value={occupation}
                onChange={(e) => setOccupation(e.target.value)}
              />
            </label>

            <div className="finos-field">
              <span>Age Group</span>
              <div className="finos-age-pills">
                <button
                  type="button"
                  className={`finos-age-pill ${ageGroup === 'above_18' ? 'active' : ''}`}
                  onClick={() => setAgeGroup('above_18')}
                >
                  <UserCheck size={14} />
                  <span>Above 18</span>
                </button>
                <button
                  type="button"
                  className={`finos-age-pill ${ageGroup === 'below_18' ? 'active' : ''}`}
                  onClick={() => setAgeGroup('below_18')}
                >
                  <Lock size={14} />
                  <span>Below 18 (Guarded)</span>
                </button>
              </div>
            </div>
          </>
        )}

        <button type="submit" className="oled-primary-cta" disabled={loading}>
          {mode === 'login' ? <LogIn size={16} /> : null}
          <span>{loading ? 'Authenticating...' : mode === 'login' ? 'Sign In Securely' : 'Create Secure Account'}</span>
          <ArrowRight size={17} />
        </button>
      </form>

      <button
        type="button"
        className="oled-secondary-btn"
        onClick={handleQuickDemo}
        disabled={loading}
      >
        <ShieldCheck size={15} />
        <span>Explore Isolated Demo Mode</span>
      </button>
    </div>
  );
}
