import React, { useState, useEffect, useCallback } from 'react';
import {
  ArrowLeft,
  ArrowUpRight,
  ChevronRight,
  PiggyBank,
  TrendingUp,
  Users,
  Briefcase,
  Plus,
  Trash2,
  Send,
  CheckCircle2,
  Database,
  Wallet
} from 'lucide-react';
import { formatINR } from '../utils/mockData';
import { finosApi } from '../services/finosApi';
import { PERSONA_CONFIGS } from '../config/personaEngine';
import DynamicPersonaModules from './DynamicPersonaModules';
import SpaceInsightsAndHistory from './SpaceInsightsAndHistory';

function ScreenHeader({ title, subtitle, onBack, badge }) {
  return (
    <div className="oled-flow-header">
      <button type="button" className="oled-back-btn" onClick={onBack} aria-label="Back">
        <ArrowLeft size={19} />
      </button>
      <div className="oled-header-text">
        <span className="oled-header-title">{title}</span>
        {subtitle && <span className="oled-header-sub">{subtitle}</span>}
      </div>
      {badge && (
        <span
          style={{
            display: 'inline-flex',
            alignItems: 'center',
            gap: '4px',
            padding: '3px 9px',
            borderRadius: '9999px',
            background: 'rgba(0, 185, 241, 0.18)',
            border: '1px solid rgba(0, 185, 241, 0.45)',
            color: '#7ee8ff',
            fontSize: '0.68rem',
            fontWeight: 700
          }}
        >
          <Database size={11} style={{ color: '#00b9f1' }} />
          <span>{badge}</span>
        </span>
      )}
    </div>
  );
}

/* 1. PERSONAL SCREEN (Houses Expenses, Budgets, plus navigation to Savings & Investments) */
export function PersonalScreen({
  balance,
  transactions,
  moduleState,
  onBack,
  onOpenSavings,
  onOpenInvestments,
  onOpenTotalInsights,
  onOpenTotalHistory,
  onTriggerPayment,
  onBoostGoal,
  onResolveApproval,
  onRequestApproval,
  onCollectInvoice
}) {
  const proCfg = PERSONA_CONFIGS.professional;
  const studentCfg = PERSONA_CONFIGS.student;
  const personalModules = [
    proCfg.modules.find((m) => m.id === 'salary_overview'),
    proCfg.modules.find((m) => m.id === 'emis_subscriptions'),
    studentCfg.modules.find((m) => m.id === 'split_bills')
  ].filter(Boolean);

  return (
    <div className="oled-flow-screen">
      <ScreenHeader
        title="Personal Finance"
        subtitle={`Available Balance · ₹${formatINR(balance)}`}
        onBack={onBack}
      />

      {/* Quick Entry Cards into Savings & Investments (inside Personal) */}
      <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '0.6rem' }}>
        <button
          type="button"
          className="finos-module-card"
          style={{ textAlign: 'left', display: 'flex', flexDirection: 'column', gap: '0.45rem' }}
          onClick={onOpenSavings}
        >
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
            <PiggyBank size={20} style={{ color: '#00b976' }} />
            <ChevronRight size={15} style={{ color: 'var(--finos-text-muted)' }} />
          </div>
          <strong style={{ fontSize: '0.9rem', color: 'var(--finos-text)' }}>Savings</strong>
          <span style={{ fontSize: '0.73rem', color: 'var(--finos-text-muted)' }}>Goals &amp; Emergency</span>
        </button>

        <button
          type="button"
          className="finos-module-card"
          style={{ textAlign: 'left', display: 'flex', flexDirection: 'column', gap: '0.45rem' }}
          onClick={onOpenInvestments}
        >
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
            <TrendingUp size={20} style={{ color: '#00b9f1' }} />
            <ChevronRight size={15} style={{ color: 'var(--finos-text-muted)' }} />
          </div>
          <strong style={{ fontSize: '0.9rem', color: 'var(--finos-text)' }}>Investments</strong>
          <span style={{ fontSize: '0.73rem', color: 'var(--finos-text-muted)' }}>SIPs &amp; Portfolio</span>
        </button>
      </div>

      <DynamicPersonaModules
        personaConfig={proCfg}
        modules={personalModules}
        balance={balance}
        transactions={transactions}
        moduleState={moduleState}
        showRankingMeta={false}
        onTriggerPayment={onTriggerPayment}
        onBoostGoal={onBoostGoal}
        onResolveApproval={onResolveApproval}
        onRequestApproval={onRequestApproval}
        onCollectInvoice={onCollectInvoice}
      />

      <SpaceInsightsAndHistory
        space="personal"
        spaceLabel="Personal"
        transactions={transactions}
        balance={balance}
        onOpenTotalInsights={onOpenTotalInsights}
        onOpenTotalHistory={onOpenTotalHistory}
      />
    </div>
  );
}

/* 2. SAVINGS SCREEN (Nested under Personal) */
export function SavingsScreen({
  balance,
  transactions,
  moduleState,
  onBack,
  onBoostGoal,
  onOpenTotalInsights,
  onOpenTotalHistory
}) {
  const teenGoalsMod = PERSONA_CONFIGS.teenager.modules.find((m) => m.id === 'savings_goals');
  const goals = teenGoalsMod?.data?.goals || [];
  const boosts = moduleState?.goalBoosts || {};
  const totalSaved = goals.reduce(
    (s, g) => s + Math.min(g.target, g.saved + (boosts[g.id] || 0)),
    0
  );

  return (
    <div className="oled-flow-screen">
      <ScreenHeader
        title="Savings & Goals"
        subtitle={`Personal · Total Saved ₹${formatINR(totalSaved)}`}
        onBack={onBack}
      />

      <div className="finos-module-card" style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
        <div>
          <span className="finos-item-meta">Liquid Balance Available</span>
          <div style={{ fontSize: '1.5rem', fontWeight: 700, fontVariantNumeric: 'tabular-nums', color: 'var(--finos-text)' }}>
            ₹{formatINR(balance)}
          </div>
        </div>
        <Wallet size={24} style={{ color: '#00b976' }} />
      </div>

      <DynamicPersonaModules
        personaConfig={PERSONA_CONFIGS.teenager}
        modules={teenGoalsMod ? [teenGoalsMod] : []}
        balance={balance}
        transactions={transactions}
        moduleState={moduleState}
        showRankingMeta={false}
        onBoostGoal={onBoostGoal}
      />

      <SpaceInsightsAndHistory
        space="savings"
        spaceLabel="Savings"
        transactions={transactions}
        balance={balance}
        extraMeta={{ totalSaved }}
        onOpenTotalInsights={onOpenTotalInsights}
        onOpenTotalHistory={onOpenTotalHistory}
      />
    </div>
  );
}

/* 3. INVESTMENTS SCREEN (Nested under Personal) */
export function InvestmentsScreen({
  balance,
  transactions,
  moduleState,
  onBack,
  onTriggerPayment,
  onOpenTotalInsights,
  onOpenTotalHistory
}) {
  const invMod = PERSONA_CONFIGS.professional.modules.find((m) => m.id === 'investments');
  const funds = invMod?.data?.funds || [];
  const totalValue = funds.reduce((s, f) => s + Number(f.value || 0), 0);

  return (
    <div className="oled-flow-screen">
      <ScreenHeader
        title="Investments & SIPs"
        subtitle={`Personal Wealth · ₹${formatINR(totalValue)}`}
        onBack={onBack}
      />

      <div className="finos-module-card" style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
        <div>
          <span className="finos-item-meta">Portfolio Value ({invMod?.data?.gainPercent || '+14.2%'})</span>
          <div style={{ fontSize: '1.5rem', fontWeight: 700, fontVariantNumeric: 'tabular-nums', color: '#00b976' }}>
            ₹{formatINR(totalValue)}
          </div>
        </div>
        <TrendingUp size={24} style={{ color: '#00b9f1' }} />
      </div>

      <DynamicPersonaModules
        personaConfig={PERSONA_CONFIGS.professional}
        modules={invMod ? [invMod] : []}
        balance={balance}
        transactions={transactions}
        moduleState={moduleState}
        showRankingMeta={false}
        onTriggerPayment={onTriggerPayment}
      />

      <SpaceInsightsAndHistory
        space="investments"
        spaceLabel="Investments"
        transactions={transactions}
        balance={balance}
        extraMeta={{ portfolioValue: totalValue }}
        onOpenTotalInsights={onOpenTotalInsights}
        onOpenTotalHistory={onOpenTotalHistory}
      />
    </div>
  );
}

/* 4. FAMILY GRAPH SCREEN (Neo4j Graph DB) */
export function FamilyGraphScreen({
  profileId,
  isBelow18,
  transactions = [],
  balance = 0,
  onBack,
  onTriggerPayment,
  onOpenTotalInsights,
  onOpenTotalHistory,
  onToast
}) {
  const [graph, setGraph] = useState(null);
  const [loading, setLoading] = useState(true);
  const [name, setName] = useState('');
  const [relationship, setRelationship] = useState('spouse');
  const [ageGroup, setAgeGroup] = useState('above_18');
  const [allowance, setAllowance] = useState('');

  const loadGraph = useCallback(async () => {
    setLoading(true);
    try {
      const res = await finosApi.fetchFamilyGraph(profileId);
      setGraph(res);
    } catch (_err) {
      // Fallback empty view
    } finally {
      setLoading(false);
    }
  }, [profileId]);

  useEffect(() => {
    loadGraph();
  }, [loadGraph]);

  const handleAdd = async (e) => {
    e.preventDefault();
    if (!name.trim() || isBelow18) return;
    try {
      const res = await finosApi.addFamilyGraphMember(profileId, {
        name: name.trim(),
        relationship,
        ageGroup,
        monthlyAllowance: Math.max(0, Number(allowance) || 0)
      });
      setGraph(res);
      setName('');
      setAllowance('');
      onToast?.('Family member added to Neo4j graph');
    } catch (err) {
      onToast?.(err.message || 'Could not add family member');
    }
  };

  const handleRemove = async (memberId) => {
    try {
      const res = await finosApi.removeFamilyGraphMember(profileId, memberId);
      setGraph(res);
      onToast?.('Removed from Neo4j family graph');
    } catch (err) {
      onToast?.(err.message || 'Could not remove member');
    }
  };

  const members = graph?.members || [];
  const rootName = graph?.root?.name || 'You';

  return (
    <div className="oled-flow-screen">
      <ScreenHeader
        title="Family Graph"
        subtitle={`${members.length} linked · ₹${formatINR(graph?.totalMonthlyAllowance || 0)}/mo`}
        onBack={onBack}
        badge={graph?.engine === 'neo4j' ? 'Neo4j' : 'Graph'}
      />

      {/* Visual SVG Neo4j Relationship Graph */}
      <div className="finos-module-card" style={{ padding: '0.85rem' }}>
        <svg viewBox="0 0 320 155" style={{ width: '100%', height: 'auto', display: 'block' }}>
          {members.slice(0, 4).map((m, idx) => {
            const total = Math.min(4, members.length);
            const x = total === 1 ? 160 : 48 + (idx * 224) / (total - 1);
            return (
              <g key={m.id}>
                <line x1="160" y1="36" x2={x} y2="112" stroke="#00b9f1" strokeWidth="1.8" />
                <text x={(160 + x) / 2} y="70" fill="var(--finos-text-muted)" fontSize="8" fontWeight="600" textAnchor="middle">
                  {m.relationship.toUpperCase()}
                </text>
                <circle cx={x} cy="112" r="20" fill="var(--finos-card)" stroke={m.ageGroup === 'below_18' ? '#f59e0b' : '#00b976'} strokeWidth="2.2" />
                <text x={x} y="115" fill="var(--finos-text)" fontSize="9.5" fontWeight="700" textAnchor="middle">
                  {m.name.slice(0, 7)}
                </text>
              </g>
            );
          })}
          <circle cx="160" cy="36" r="22" fill="#002e6e" />
          <text x="160" y="40" fill="#ffffff" fontSize="10" fontWeight="700" textAnchor="middle">
            {rootName.slice(0, 8)}
          </text>
        </svg>
      </div>

      {loading ? (
        <p className="finos-item-meta">Loading Neo4j family network...</p>
      ) : (
        <div className="finos-list-stack">
          {members.map((m) => (
            <div key={m.id} className="finos-list-row">
              <div>
                <strong>{m.name}</strong>
                <span className="finos-list-meta">
                  {m.relationship} · {m.ageGroup === 'below_18' ? 'Below 18 (Guarded)' : 'Above 18'}
                  {m.monthlyAllowance > 0 ? ` · ₹${formatINR(m.monthlyAllowance)}/mo` : ''}
                </span>
              </div>
              <div style={{ display: 'flex', alignItems: 'center', gap: '0.4rem' }}>
                <button
                  type="button"
                  className="finos-action-pill"
                  onClick={() =>
                    onTriggerPayment?.({
                      id: `fam_pay_${m.id}`,
                      name: `${m.name} (${m.relationship})`,
                      upiId: m.upiId,
                      category: 'Family Allowance',
                      amount: m.monthlyAllowance || 500,
                      note: `Family transfer to ${m.name}`,
                      initial: m.name.charAt(0).toUpperCase()
                    })
                  }
                >
                  <Send size={12} />
                  <span>Send</span>
                </button>
                {!isBelow18 && (
                  <button
                    type="button"
                    className="finos-icon-del"
                    onClick={() => handleRemove(m.id)}
                    aria-label={`Remove ${m.name}`}
                  >
                    <Trash2 size={14} />
                  </button>
                )}
              </div>
            </div>
          ))}
        </div>
      )}

      {!isBelow18 && (
        <form className="finos-module-card finos-inline-add" onSubmit={handleAdd}>
          <strong style={{ fontSize: '0.84rem', color: 'var(--finos-text)' }}>Add Family Node (Neo4j)</strong>
          <input
            type="text"
            className="oled-text-input"
            value={name}
            onChange={(e) => setName(e.target.value)}
            placeholder="Name (e.g. Meera, Kavin)"
            required
          />
          <div className="finos-inline-row2">
            <select value={relationship} onChange={(e) => setRelationship(e.target.value)}>
              <option value="spouse">Spouse</option>
              <option value="child">Child</option>
              <option value="parent">Parent</option>
              <option value="sibling">Sibling</option>
              <option value="dependent">Dependent</option>
            </select>
            <select value={ageGroup} onChange={(e) => setAgeGroup(e.target.value)}>
              <option value="above_18">Above 18</option>
              <option value="below_18">Below 18</option>
            </select>
            <input
              type="number"
              min={0}
              value={allowance}
              onChange={(e) => setAllowance(e.target.value)}
              placeholder="₹/mo"
            />
          </div>
          <button type="submit" className="oled-primary-cta" style={{ padding: '0.7rem' }}>
            <Plus size={15} />
            <span>Add to Family Graph</span>
          </button>
        </form>
      )}

      <SpaceInsightsAndHistory
        space="family"
        spaceLabel="Family"
        transactions={transactions}
        balance={balance}
        extraMeta={{
          memberCount: members.length,
          monthlyAllowance: graph?.totalMonthlyAllowance || 0
        }}
        onOpenTotalInsights={onOpenTotalInsights}
        onOpenTotalHistory={onOpenTotalHistory}
      />
    </div>
  );
}

/* 5. BUSINESS GRAPH SCREEN (Neo4j Suppliers & Customers Network) */
export function BusinessGraphScreen({
  profileId,
  transactions = [],
  balance = 0,
  onBack,
  onTriggerPayment,
  onSimulateIncoming,
  onOpenTotalInsights,
  onOpenTotalHistory,
  onToast
}) {
  const [graph, setGraph] = useState(null);
  const [loading, setLoading] = useState(true);
  const [tab, setTab] = useState('all'); // 'all' | 'suppliers' | 'customers'
  const [role, setRole] = useState('supplier');
  const [partyName, setPartyName] = useState('');
  const [partyUpi, setPartyUpi] = useState('');
  const [partyAmount, setPartyAmount] = useState('');

  const loadGraph = useCallback(async () => {
    setLoading(true);
    try {
      const res = await finosApi.fetchBusinessGraph(profileId);
      setGraph(res);
    } catch (_err) {
      // ignore
    } finally {
      setLoading(false);
    }
  }, [profileId]);

  useEffect(() => {
    loadGraph();
  }, [loadGraph]);

  const handleAddParty = async (e) => {
    e.preventDefault();
    if (!partyName.trim() || !partyUpi.trim()) return;
    try {
      const cleanUpi = partyUpi.includes('@') ? partyUpi.trim() : `${partyUpi.trim()}@mock`;
      const res = await finosApi.addBusinessParty(profileId, {
        role,
        name: partyName.trim(),
        upiId: cleanUpi,
        amount: Math.max(0, Number(partyAmount) || 0),
        dueInDays: 5
      });
      setGraph(res);
      setPartyName('');
      setPartyUpi('');
      setPartyAmount('');
      onToast?.(`Added ${role} to Neo4j business graph`);
    } catch (err) {
      onToast?.(err.message || 'Could not add party');
    }
  };

  const handleSettle = async (party) => {
    try {
      const res = await finosApi.settleBusinessParty(profileId, party.id);
      setGraph(res);
      if (party.role === 'customer' && party.amount > 0) {
        onSimulateIncoming?.(party.amount);
      }
      onToast?.(`Marked ${party.name} settled in Neo4j`);
    } catch (err) {
      onToast?.(err.message || 'Could not settle');
    }
  };

  const suppliers = graph?.suppliers || [];
  const customers = graph?.customers || [];

  return (
    <div className="oled-flow-screen">
      <ScreenHeader
        title={graph?.business?.name || 'Business Network'}
        subtitle={`Payable ₹${formatINR(graph?.totals?.totalPayable || 0)} · Receivable ₹${formatINR(graph?.totals?.totalReceivable || 0)}`}
        onBack={onBack}
        badge={graph?.engine === 'neo4j' ? 'Neo4j' : 'Graph'}
      />

      {/* Visual Neo4j Suppliers -> Business -> Customers Graph */}
      <div className="finos-module-card" style={{ padding: '0.85rem' }}>
        <svg viewBox="0 0 320 140" style={{ width: '100%', height: 'auto', display: 'block' }}>
          {suppliers.slice(0, 3).map((s, i) => {
            const y = 26 + i * 44;
            return (
              <g key={s.id}>
                <line x1="68" y1={y} x2="140" y2="70" stroke="#f59e0b" strokeWidth="1.8" />
                <rect x="6" y={y - 14} width="64" height="28" rx="8" fill="var(--finos-card)" stroke="#f59e0b" strokeWidth="1.6" />
                <text x="38" y={y + 3} fill="var(--finos-text)" fontSize="8" fontWeight="600" textAnchor="middle">
                  {s.name.slice(0, 9)}
                </text>
              </g>
            );
          })}
          {customers.slice(0, 3).map((c, i) => {
            const y = 26 + i * 44;
            return (
              <g key={c.id}>
                <line x1="180" y1="70" x2="252" y2={y} stroke="#00b976" strokeWidth="1.8" />
                <rect x="250" y={y - 14} width="64" height="28" rx="8" fill="var(--finos-card)" stroke="#00b976" strokeWidth="1.6" />
                <text x="282" y={y + 3} fill="var(--finos-text)" fontSize="8" fontWeight="600" textAnchor="middle">
                  {c.name.slice(0, 9)}
                </text>
              </g>
            );
          })}
          <circle cx="160" cy="70" r="24" fill="#002e6e" stroke="#00b9f1" strokeWidth="2" />
          <text x="160" y="73" fill="#ffffff" fontSize="8.5" fontWeight="700" textAnchor="middle">
            BUSINESS
          </text>
        </svg>
      </div>

      {/* Filter Tabs */}
      <div className="oled-segmented-tabs">
        <button type="button" className={`oled-seg-tab ${tab === 'all' ? 'active' : ''}`} onClick={() => setTab('all')}>
          All ({suppliers.length + customers.length})
        </button>
        <button type="button" className={`oled-seg-tab ${tab === 'suppliers' ? 'active' : ''}`} onClick={() => setTab('suppliers')}>
          Suppliers ({suppliers.length})
        </button>
        <button type="button" className={`oled-seg-tab ${tab === 'customers' ? 'active' : ''}`} onClick={() => setTab('customers')}>
          Customers ({customers.length})
        </button>
      </div>

      {loading ? (
        <p className="finos-item-meta">Loading Neo4j business graph...</p>
      ) : (
        <div className="finos-list-stack">
          {(tab === 'all' || tab === 'suppliers') &&
            suppliers.map((s) => (
              <div key={s.id} className="finos-list-row">
                <div>
                  <strong>{s.name}</strong>
                  <span className="finos-list-meta">
                    Supplier · {s.status === 'settled' ? 'Settled' : `Payable ₹${formatINR(s.amount)}`}
                  </span>
                </div>
                {s.status !== 'settled' ? (
                  <button
                    type="button"
                    className="finos-action-pill"
                    onClick={() =>
                      onTriggerPayment?.({
                        id: s.id,
                        name: s.name,
                        upiId: s.upiId,
                        category: 'Supplier Payment',
                        amount: s.amount || 1000,
                        note: `Supplier invoice (${s.name})`,
                        initial: s.name.charAt(0).toUpperCase()
                      })
                    }
                  >
                    <span>Pay ₹{formatINR(s.amount)}</span>
                    <ArrowUpRight size={12} />
                  </button>
                ) : (
                  <CheckCircle2 size={16} style={{ color: '#00b976' }} />
                )}
              </div>
            ))}

          {(tab === 'all' || tab === 'customers') &&
            customers.map((c) => (
              <div key={c.id} className="finos-list-row">
                <div>
                  <strong>{c.name}</strong>
                  <span className="finos-list-meta">
                    Customer · {c.status === 'settled' ? 'Collected' : `Receivable ₹${formatINR(c.amount)}`}
                  </span>
                </div>
                {c.status !== 'settled' ? (
                  <button
                    type="button"
                    className="finos-action-pill"
                    onClick={() => handleSettle(c)}
                  >
                    <span>Collect ₹{formatINR(c.amount)}</span>
                  </button>
                ) : (
                  <CheckCircle2 size={16} style={{ color: '#00b976' }} />
                )}
              </div>
            ))}
        </div>
      )}

      {/* Add Supplier or Customer to Neo4j */}
      <form className="finos-module-card finos-inline-add" onSubmit={handleAddParty}>
        <strong style={{ fontSize: '0.84rem', color: 'var(--finos-text)' }}>Add Supplier / Customer (Neo4j)</strong>
        <div className="finos-inline-row2" style={{ gridTemplateColumns: '1fr 1fr' }}>
          <select value={role} onChange={(e) => setRole(e.target.value)}>
            <option value="supplier">Supplier (Payable)</option>
            <option value="customer">Customer (Receivable)</option>
          </select>
          <input
            type="number"
            min={0}
            value={partyAmount}
            onChange={(e) => setPartyAmount(e.target.value)}
            placeholder="Amount ₹"
          />
        </div>
        <input
          type="text"
          className="oled-text-input"
          value={partyName}
          onChange={(e) => setPartyName(e.target.value)}
          placeholder="Name (e.g. Bharat Logistics)"
          required
        />
        <input
          type="text"
          className="oled-text-input"
          value={partyUpi}
          onChange={(e) => setPartyUpi(e.target.value)}
          placeholder="UPI ID (e.g. bharat@mock)"
          required
        />
        <button type="submit" className="oled-primary-cta" style={{ padding: '0.7rem' }}>
          <Plus size={15} />
          <span>Add to Business Graph</span>
        </button>
      </form>

      <SpaceInsightsAndHistory
        space="business"
        spaceLabel="Business"
        transactions={transactions}
        balance={balance}
        extraMeta={{
          totalPayable: graph?.totals?.totalPayable || 0,
          totalReceivable: graph?.totals?.totalReceivable || 0
        }}
        onOpenTotalInsights={onOpenTotalInsights}
        onOpenTotalHistory={onOpenTotalHistory}
      />
    </div>
  );
}
