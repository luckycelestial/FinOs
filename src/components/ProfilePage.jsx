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
  onSaveSettings,
  onTogglePinFeature,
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

  const handleControlModeSwitch = (nextMode) => {
    setControlMode(nextMode);
    const nextFamily = nextMode === 'parental_controlled' ? [] : familyMembers;
    if (nextMode === 'parental_controlled') {
      setFamilyMembers([]);
    }
    persistUpdate(
      {
        controlMode: nextMode,
        approvalThreshold: Number(approvalThreshold) || 500,
        familyMembers: nextFamily
      },
      nextMode === 'parental_controlled'
        ? 'Switched to Below 18 (Parental Controlled)'
        : 'Switched to Above 18 (Own Controlled)'
    );
  };

  const handleSaveIdentity = (e) => {
    e.preventDefault();
    persistUpdate(
      {
        displayName: displayName.trim() || personaConfig?.profile?.name,
        occupation: occupation.trim(),
        controlMode,
        approvalThreshold: Number(approvalThreshold) || 500
      },
      'Profile settings saved'
    );
  };

  const handleAddFamilyMember = (e) => {
    e.preventDefault();
    if (!memberName.trim() || isParentalControlled) return;
    const nextMember = {
      id: `fam-${Date.now().toString(36)}`,
      name: memberName.trim(),
      relationship: memberRelation,
      ageGroup: memberRelation === 'child' ? memberAgeGroup : memberAgeGroup,
      monthlyAllowance: Math.max(0, Number(memberAllowance) || 0)
    };
    const nextList = [...familyMembers, nextMember];
    setFamilyMembers(nextList);
    setMemberName('');
    setMemberAllowance('');
    persistUpdate({ familyMembers: nextList }, `Added ${nextMember.name} (${RELATIONSHIP_LABELS[nextMember.relationship]})`);
  };

  const handleRemoveFamilyMember = (id) => {
    if (isParentalControlled) return;
    const nextList = familyMembers.filter((m) => m.id !== id);
    setFamilyMembers(nextList);
    persistUpdate({ familyMembers: nextList }, 'Family member removed');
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

      {/* Age & Governance Mode Switch */}
      <section className="finos-profile-card">
        <div className="finos-profile-section-head">
          <ShieldCheck size={16} />
          <div>
            <h3>Account Control & Age Mode</h3>
            <p>Choose whether spending & modules are guardian-locked or self-managed</p>
          </div>
        </div>

        <div className="finos-governance-grid">
          <button
            type="button"
            className={`finos-gov-option ${isParentalControlled ? 'active' : ''}`}
            onClick={() => handleControlModeSwitch('parental_controlled')}
            disabled={saving}
          >
            <div className="finos-gov-icon">
              <Lock size={16} />
            </div>
            <div className="finos-gov-copy">
              <strong>Below 18</strong>
              <span>Parental Controlled</span>
              <small>Approval guardrail & supervised limits</small>
            </div>
          </button>

          <button
            type="button"
            className={`finos-gov-option ${!isParentalControlled ? 'active' : ''}`}
            onClick={() => handleControlModeSwitch('own_controlled')}
            disabled={saving}
          >
            <div className="finos-gov-icon">
              <UserCheck size={16} />
            </div>
            <div className="finos-gov-copy">
              <strong>Above 18</strong>
              <span>Own Controlled</span>
              <small>Full modules, family & goals control</small>
            </div>
          </button>
        </div>

        {isParentalControlled ? (
          <div className="finos-guardian-box">
            <div className="finos-guardian-row">
              <div>
                <strong>Guardian Oversight Active</strong>
                <p>Payments exceeding ₹{approvalThreshold} trigger mandatory parent approval during preflight.</p>
              </div>
              <div className="finos-threshold-wrap">
                <label htmlFor="approval-threshold-input">Limit (₹)</label>
                <input
                  id="approval-threshold-input"
                  type="number"
                  min={50}
                  max={50000}
                  value={approvalThreshold}
                  onChange={(e) => setApprovalThreshold(e.target.value)}
                />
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
              Switch to <strong>Above 18 (Own Controlled)</strong> to add spouse, children, or dependent allowances.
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

      {/* App Route & PWA Info */}
      <section className="finos-profile-card compact">
        <div className="finos-app-route-foot">
          <div>
            <strong>Standalone PWA Path: <code>/{routeSlug}</code></strong>
            <p>Install this route directly from browser menu (&ldquo;Add to Home screen&rdquo;)</p>
          </div>
          <a href="/" className="finos-launcher-link">
            All Apps <ExternalLink size={12} />
          </a>
        </div>
      </section>
    </div>
  );
}
