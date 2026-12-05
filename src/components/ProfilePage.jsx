import React, { useState, useEffect } from 'react';
import {
  ShieldCheck,
  UserCheck,
  Users,
  Target,
  Sliders,
  Plus,
  Trash2,
  Lock,
  CheckCircle2,
  Database,
  ExternalLink
} from 'lucide-react';
import { finosApi } from '../services/finosApi';

const RELATIONSHIP_LABELS = {
  spouse: 'Spouse / Partner',
  child: 'Child',
  parent: 'Parent',
  sibling: 'Sibling',
  dependent: 'Dependent'
};

export function ProfilePage({
  profileId,
  routeSlug,
  personaConfig,
  backendProfile,
  pinnedFeatures = [],
  enabledSpaces = { personal: true, family: true, business: true, investments: true },
  customGoals = [],
  onCreateGoal,
  onToggleSpace,
  onSaveSettings,
  onTogglePinFeature,
  onOpenInfraConsole,
  onLogout,
  authUser,
  onToast
}) {
  const initialControlMode =
    backendProfile?.identity?.controlMode ||
    (personaConfig?.id === 'teenager' ? 'parental_controlled' : 'own_controlled');

  const [displayName, setDisplayName] = useState(
    backendProfile?.displayName || personaConfig?.profile?.name || ''
  );
  const [occupation, setOccupation] = useState(backendProfile?.identity?.occupation || personaConfig?.label || '');
  const [controlMode, setControlMode] = useState(initialControlMode);
  const [approvalThreshold, setApprovalThreshold] = useState(
    backendProfile?.financialSnapshot?.modules?.spendingLimit?.approvalThreshold ?? 500
  );
  const [familyMembers, setFamilyMembers] = useState(backendProfile?.familyMembers || []);
  const [goals, setGoals] = useState(backendProfile?.intent?.goals || []);
  const [saving, setSaving] = useState(false);
  const [saveNotice, setSaveNotice] = useState('');

  // Add Family Member form state
  const [memberName, setMemberName] = useState('');
  const [memberRelation, setMemberRelation] = useState('spouse');
  const [memberAgeGroup, setMemberAgeGroup] = useState('above_18');
  const [memberAllowance, setMemberAllowance] = useState('');

  // Add Custom Goal form state
  const [goalTitle, setGoalTitle] = useState('');
  const [goalTarget, setGoalTarget] = useState('');
  const [goalPriority, setGoalPriority] = useState('high');

  useEffect(() => {
    if (!backendProfile) return;
    setDisplayName(backendProfile.displayName || personaConfig?.profile?.name || '');
    setOccupation(backendProfile.identity?.occupation || '');
    setControlMode(
      backendProfile.identity?.controlMode ||
        (personaConfig?.id === 'teenager' ? 'parental_controlled' : 'own_controlled')
    );
    setApprovalThreshold(
      backendProfile.financialSnapshot?.modules?.spendingLimit?.approvalThreshold ?? 500
    );
    setFamilyMembers(Array.isArray(backendProfile.familyMembers) ? backendProfile.familyMembers : []);
    setGoals(Array.isArray(backendProfile.intent?.goals) ? backendProfile.intent.goals : []);
  }, [backendProfile, personaConfig?.id, personaConfig?.profile?.name]);

  // STATIC-014: Keep ProfilePage family members synced with Neo4j Family Graph
  useEffect(() => {
    let active = true;
    finosApi
      .fetchFamilyGraph(profileId)
      .then((res) => {
        if (active && Array.isArray(res?.members)) {
          setFamilyMembers(res.members);
        }
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, [profileId]);

  const isParentalControlled = controlMode === 'parental_controlled';
  const availableFeatures = [
    ...(personaConfig?.quickActions || []).map((q) => ({ id: q.id, label: q.label, kind: 'Action' })),
    ...(personaConfig?.modules || []).map((m) => ({ id: m.id, label: m.title, kind: 'Module' }))
  ];

  const persistUpdate = async (patch, customToast) => {
    if (!onSaveSettings) return;
    setSaving(true);
    setSaveNotice('');
    try {
      await onSaveSettings(patch);
      setSaveNotice('Saved to PostgreSQL');
      if (customToast && onToast) onToast(customToast);
    } catch (err) {
      if (onToast) onToast(err.message || 'Could not save settings');
    } finally {
      setSaving(false);
    }
  };

  const handleSaveIdentity = (e) => {
    e.preventDefault();
    persistUpdate(
      {
        displayName: displayName.trim() || personaConfig?.profile?.name,
        occupation: occupation.trim()
      },
      'Profile identity saved'
    );
  };

  const handleAddFamilyMember = async (e) => {
    e.preventDefault();
    if (!memberName.trim() || isParentalControlled) return;
    const payload = {
      name: memberName.trim(),
      relationship: memberRelation,
      ageGroup: memberAgeGroup,
      monthlyAllowance: Math.max(0, Number(memberAllowance) || 0)
    };
    setMemberName('');
    setMemberAllowance('');
    try {
      const graphRes = await finosApi.addFamilyGraphMember(profileId, payload);
      const nextList = Array.isArray(graphRes?.members) ? graphRes.members : [...familyMembers, { id: `fam-${Date.now().toString(36)}`, ...payload }];
      setFamilyMembers(nextList);
      await persistUpdate({ familyMembers: nextList }, `Added ${payload.name} (${RELATIONSHIP_LABELS[payload.relationship]}) to Neo4j & Profile`);
    } catch (_err) {
      const nextMember = { id: `fam-${Date.now().toString(36)}`, ...payload };
      const nextList = [...familyMembers, nextMember];
      setFamilyMembers(nextList);
      persistUpdate({ familyMembers: nextList }, `Added ${nextMember.name} (${RELATIONSHIP_LABELS[nextMember.relationship]})`);
    }
  };

  const handleRemoveFamilyMember = async (id) => {
    if (isParentalControlled) return;
    try {
      const graphRes = await finosApi.removeFamilyGraphMember(profileId, id);
      const nextList = Array.isArray(graphRes?.members) ? graphRes.members : familyMembers.filter((m) => m.id !== id);
      setFamilyMembers(nextList);
      await persistUpdate({ familyMembers: nextList }, 'Family member removed from Neo4j & Profile');
    } catch (_err) {
      const nextList = familyMembers.filter((m) => m.id !== id);
      setFamilyMembers(nextList);
      persistUpdate({ familyMembers: nextList }, 'Family member removed');
    }
  };

  const handleAddGoal = (e) => {
    e.preventDefault();
    if (!goalTitle.trim()) return;
    const newGoal = {
      key: `goal-${Date.now().toString(36)}`,
      title: goalTitle.trim(),
      targetAmount: Math.max(0, Number(goalTarget) || 0),
      priority: goalPriority
    };
    const nextGoals = [...goals, newGoal];
    setGoals(nextGoals);
    if (newGoal.targetAmount > 0 && onCreateGoal) {
      onCreateGoal({ title: newGoal.title, target: newGoal.targetAmount, boostAmount: 500 });
    }
    setGoalTitle('');
    setGoalTarget('');
    persistUpdate({ goals: nextGoals }, `Added goal: ${newGoal.title}`);
  };

  const handleRemoveGoal = (key) => {
    const nextGoals = goals.filter((g) => g.key !== key);
    setGoals(nextGoals);
    persistUpdate({ goals: nextGoals }, 'Goal removed');
  };

  return (
    <div className="finos-profile-page">
      {/* Header Summary Card */}
      <section className="finos-profile-card">
        <div className="finos-profile-top">
          <div className="finos-profile-avatar">
            {(displayName || personaConfig?.profile?.name || 'F').slice(0, 1).toUpperCase()}
          </div>
          <div className="finos-profile-meta">
            <div className="finos-profile-title-row">
              <h2>{displayName || personaConfig?.profile?.name}</h2>
              <span className="finos-mode-tag">{personaConfig?.label}</span>
            </div>
            <p className="finos-profile-sub">
              {isParentalControlled
                ? 'Below 18 · Parental Controlled Account'
                : 'Above 18 · Own Controlled Account'}
            </p>
          </div>
        </div>

        <div className="finos-storage-row">
          <span>
            <Database size={12} /> Synced profile: <code>{profileId}</code>
          </span>
          {saveNotice ? (
            <span className="finos-saved-txt">
              <CheckCircle2 size={12} /> {saveNotice}
            </span>
          ) : null}
        </div>
      </section>

      {/* Fixed Age & Governance Status (Read-Only) */}
      <section className="finos-profile-card">
        <div className="finos-profile-section-head">
          <ShieldCheck size={16} />
          <div>
            <h3>Account Age &amp; Governance</h3>
            <p>Verified account age tier is locked and cannot be changed</p>
          </div>
        </div>

        <div className="finos-gov-option active" style={{ width: '100%' }}>
          <div className="finos-gov-icon">
            {isParentalControlled ? <Lock size={16} /> : <UserCheck size={16} />}
          </div>
          <div className="finos-gov-copy">
            <strong>{isParentalControlled ? 'Below 18' : 'Above 18'}</strong>
            <span>
              {isParentalControlled
                ? 'Parental Controlled · Locked'
                : 'Own Controlled · Fixed Adult Tier'}
            </span>
            <small>
              {isParentalControlled
                ? 'Guardian approval rules apply; family & age settings are restricted.'
                : 'Full self-control over features, family members & custom financial goals.'}
            </small>
          </div>
        </div>

        {isParentalControlled ? (
          <div className="finos-guardian-box">
            <div className="finos-guardian-row">
              <div>
                <strong>Guardian Oversight Active (Locked)</strong>
                <p>
                  Payments above ₹{approvalThreshold} trigger mandatory parent approval during preflight.
                </p>
              </div>
              <div className="finos-threshold-wrap" style={{ textAlign: 'right' }}>
                <label>Limit</label>
                <strong style={{ fontSize: '0.85rem', color: 'var(--finos-text)', fontVariantNumeric: 'tabular-nums' }}>
                  ₹{approvalThreshold}
                </strong>
              </div>
            </div>
          </div>
        ) : null}
      </section>

      {/* Identity Form */}
      <section className="finos-profile-card">
        <div className="finos-profile-section-head">
          <UserCheck size={16} />
          <div>
            <h3>Personal Identity</h3>
            <p>Tailors FinOS Context Engine reasoning to your life stage</p>
          </div>
        </div>
        <form className="finos-profile-form" onSubmit={handleSaveIdentity}>
          <label className="finos-field">
            <span>Display Name</span>
            <input
              type="text"
              value={displayName}
              onChange={(e) => setDisplayName(e.target.value)}
              placeholder="Your name"
            />
          </label>
          <label className="finos-field">
            <span>Occupation / Role</span>
            <input
              type="text"
              value={occupation}
              onChange={(e) => setOccupation(e.target.value)}
              placeholder="e.g. Software Engineer, Student, Merchant"
            />
          </label>
          <button type="submit" className="finos-solid-btn" disabled={saving}>
            {saving ? 'Saving...' : 'Save Profile Identity'}
          </button>
        </form>
      </section>

      {/* Above 18 Family Section */}
      <section className="finos-profile-card">
        <div className="finos-profile-section-head">
          <Users size={16} />
          <div>
            <h3>Family Members {isParentalControlled ? '(Locked Under 18)' : ''}</h3>
            <p>Add spouse, children, parents or dependents you manage or send allowances to</p>
          </div>
        </div>

        {isParentalControlled ? (
          <div className="finos-locked-notice">
            <Lock size={15} />
            <span>
              Available only on <strong>Above 18 (Own Controlled)</strong> accounts.
            </span>
          </div>
        ) : (
          <>
            {familyMembers.length > 0 ? (
              <div className="finos-list-stack">
                {familyMembers.map((member) => (
                  <div key={member.id} className="finos-list-row">
                    <div>
                      <strong>{member.name}</strong>
                      <span className="finos-list-meta">
                        {RELATIONSHIP_LABELS[member.relationship] || member.relationship} ·{' '}
                        {member.ageGroup === 'below_18' ? 'Below 18' : 'Above 18'}
                        {member.monthlyAllowance > 0 ? ` · ₹${member.monthlyAllowance}/mo` : ''}
                      </span>
                    </div>
                    <button
                      type="button"
                      className="finos-icon-del"
                      aria-label={`Remove ${member.name}`}
                      onClick={() => handleRemoveFamilyMember(member.id)}
                    >
                      <Trash2 size={14} />
                    </button>
                  </div>
                ))}
              </div>
            ) : (
              <p className="finos-empty-hint">No family members added yet.</p>
            )}

            <form className="finos-inline-add" onSubmit={handleAddFamilyMember}>
              <input
                type="text"
                value={memberName}
                onChange={(e) => setMemberName(e.target.value)}
                placeholder="Member name (e.g. Meera, Kavin)"
                required
              />
              <div className="finos-inline-row2">
                <select value={memberRelation} onChange={(e) => setMemberRelation(e.target.value)}>
                  <option value="spouse">Spouse / Partner</option>
                  <option value="child">Child</option>
                  <option value="parent">Parent</option>
                  <option value="sibling">Sibling</option>
                  <option value="dependent">Dependent</option>
                </select>
                <select value={memberAgeGroup} onChange={(e) => setMemberAgeGroup(e.target.value)}>
                  <option value="above_18">Above 18</option>
                  <option value="below_18">Below 18</option>
                </select>
                <input
                  type="number"
                  min={0}
                  value={memberAllowance}
                  onChange={(e) => setMemberAllowance(e.target.value)}
                  placeholder="₹/mo"
                />
              </div>
              <button type="submit" className="finos-solid-btn secondary" disabled={saving}>
                <Plus size={14} /> Add Family Member
              </button>
            </form>
          </>
        )}
      </section>

      {/* Financial Goals Section */}
      <section className="finos-profile-card">
        <div className="finos-profile-section-head">
          <Target size={16} />
          <div>
            <h3>Your Financial Goals</h3>
            <p>Goals feed the Context Engine ranking & payment preflight checks</p>
          </div>
        </div>

        {goals.length > 0 ? (
          <div className="finos-list-stack">
            {goals.map((g) => (
              <div key={g.key} className="finos-list-row">
                <div>
                  <strong>{g.title}</strong>
                  <span className="finos-list-meta">
                    Priority: {g.priority}
                    {g.targetAmount > 0 ? ` · Target ₹${Number(g.targetAmount).toLocaleString('en-IN')}` : ''}
                  </span>
                </div>
                {!isParentalControlled ? (
                  <button
                    type="button"
                    className="finos-icon-del"
                    aria-label={`Remove ${g.title}`}
                    onClick={() => handleRemoveGoal(g.key)}
                  >
                    <Trash2 size={14} />
                  </button>
                ) : null}
              </div>
            ))}
          </div>
        ) : (
          <p className="finos-empty-hint">No custom goals configured yet.</p>
        )}

        {!isParentalControlled ? (
          <form className="finos-inline-add" onSubmit={handleAddGoal}>
            <input
              type="text"
              value={goalTitle}
              onChange={(e) => setGoalTitle(e.target.value)}
              placeholder="Goal title (e.g. Family Emergency Fund)"
              required
            />
            <div className="finos-inline-row2">
              <input
                type="number"
                min={0}
                value={goalTarget}
                onChange={(e) => setGoalTarget(e.target.value)}
                placeholder="Target ₹"
              />
              <select value={goalPriority} onChange={(e) => setGoalPriority(e.target.value)}>
                <option value="high">High priority</option>
                <option value="medium">Medium priority</option>
                <option value="low">Low priority</option>
              </select>
            </div>
            <button type="submit" className="finos-solid-btn secondary" disabled={saving}>
              <Plus size={14} /> Add Custom Goal
            </button>
          </form>
        ) : null}
      </section>

      {/* Bottom Navigation Bar Spaces (Show / Hide in Down Nav Bar) */}
      <section className="finos-profile-card">
        <div className="finos-profile-section-head">
          <Sliders size={16} />
          <div>
            <h3>Bottom Navigation Spaces</h3>
            <p>Choose which tabs appear in the bottom navigation bar</p>
          </div>
        </div>

        <div className="finos-feature-checks">
          {[
            { key: 'personal', label: 'Personal', desc: 'Budgets, Splits & Savings' },
            { key: 'family', label: 'Family', desc: 'Neo4j Household Graph' },
            { key: 'business', label: 'Business', desc: 'Neo4j Suppliers & Customers' },
            { key: 'investments', label: 'Investments', desc: 'SIPs & Mutual Funds' }
          ].map((sp) => {
            const isOn = Boolean(enabledSpaces?.[sp.key]);
            return (
              <button
                key={sp.key}
                type="button"
                className={`finos-feature-check ${isOn ? 'pinned' : ''}`}
                onClick={() => onToggleSpace?.(sp.key)}
              >
                <div className="finos-feat-left">
                  <span className="finos-feat-kind">{isOn ? 'Shown' : 'Hidden'}</span>
                  <div>
                    <strong style={{ display: 'block' }}>{sp.label}</strong>
                    <span style={{ fontSize: '0.67rem', color: 'var(--finos-text-muted)' }}>{sp.desc}</span>
                  </div>
                </div>
                <span className="finos-feat-state">{isOn ? 'Enabled' : 'Enable'}</span>
              </button>
            );
          })}
        </div>
      </section>

      {/* Decide What Features You Want (Pinned / Active Modules) */}
      <section className="finos-profile-card">
        <div className="finos-profile-section-head">
          <Sliders size={16} />
          <div>
            <h3>Decide Your Features & Modules</h3>
            <p>
              {isParentalControlled
                ? 'Core supervised modules enabled; pin favorite study/allowance shortcuts'
                : 'Pin the actions and modules you want prioritized on your Home screen'}
            </p>
          </div>
        </div>

        <div className="finos-feature-checks">
          {availableFeatures.map((feat) => {
            const isPinned = pinnedFeatures.includes(feat.id);
            return (
              <button
                key={feat.id}
                type="button"
                className={`finos-feature-check ${isPinned ? 'pinned' : ''}`}
                onClick={() => onTogglePinFeature && onTogglePinFeature(feat.id)}
              >
                <div className="finos-feat-left">
                  <span className="finos-feat-kind">{feat.kind}</span>
                  <strong>{feat.label}</strong>
                </div>
                <span className="finos-feat-state">{isPinned ? 'Pinned' : 'Pin'}</span>
              </button>
            );
          })}
        </div>
      </section>

      {/* Infrastructure & Observability Console */}
      {onOpenInfraConsole && (
        <section className="finos-profile-card compact">
          <div className="finos-row-between">
            <div>
              <strong style={{ fontSize: '0.88rem', color: 'var(--finos-text)' }}>
                Infrastructure &amp; SDK Console
              </strong>
              <p className="finos-item-meta">
                Live API latency, PostgreSQL/Neo4j metrics, Failure Lab, Outbox &amp; 1M Benchmark
              </p>
            </div>
            <button
              type="button"
              className="finos-action-pill approve"
              onClick={onOpenInfraConsole}
            >
              <Database size={12} />
              <span>Open Console</span>
            </button>
          </div>
        </section>
      )}

      {/* Quick Persona Profiles */}
      {onLogout && (
        <section className="finos-profile-card compact">
          <div className="finos-row-between">
            <div>
              <strong style={{ fontSize: '0.88rem', color: 'var(--finos-text)' }}>
                Active Session ({authUser?.isDemo ? 'Isolated Demo' : 'Authenticated'})
              </strong>
              <p className="finos-item-meta">
                {authUser?.email || profileId} · Roles: {(authUser?.roles || ['owner']).join(', ')}
              </p>
            </div>
            <button
              type="button"
              className="finos-action-pill decline"
              onClick={onLogout}
            >
              <span>Sign Out</span>
            </button>
          </div>
        </section>
      )}
      <section className="finos-profile-card compact">
        <div style={{ display: 'flex', flexDirection: 'column', gap: '0.45rem' }}>
          <strong style={{ fontSize: '0.78rem', color: 'var(--finos-text)' }}>Demo Persona Profiles</strong>
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(4, 1fr)', gap: '0.35rem' }}>
            {[
              { slug: 'ramesh', label: 'Ramesh' },
              { slug: 'ashok', label: 'Ashok' },
              { slug: 'vikram', label: 'Vikram' },
              { slug: 'velraj', label: 'Velraj' }
            ].map((p) => (
              <a key={p.slug} href={`/${p.slug}`} className="finos-launcher-link" style={{ justifyContent: 'center' }}>
                {p.label}
              </a>
            ))}
          </div>
        </div>
      </section>
    </div>
  );
}
