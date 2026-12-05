import React, { useState, useEffect, useCallback, useRef } from 'react';
import {
  Volume2,
  VolumeX,
  Bell,
  Home,
  ScanLine,
  Wallet,
  Users,
  Briefcase,
  TrendingUp,
  Settings,
  User,
  QrCode,
  CheckCircle2,
  RotateCw,
  Sun,
  Moon,
  Copy,
  Check,
  ArrowLeft,
  Sparkles
} from 'lucide-react';
import {
  PERSONA_CONFIGS,
  STUDENT_DEMO_PROFILES,
  getPersonaConfig
} from '../config/personaEngine';
import {
  generateDemoTxnId,
  generateDemoUtr,
  formatINR
} from '../utils/mockData';
import { toPaise, fromPaise, subtractPaise, addPaise } from '../utils/money';
import {
  normalizeClientTransaction,
  BANK_ACCOUNTS_BY_PROFILE
} from '../utils/transactionModel';
import { soundFx } from '../utils/audio';
import { buildUpiDeepLink } from '../utils/upiParser';
import { finosApi } from '../services/finosApi';
import { useFinancialContext } from '../hooks/useFinancialContext';
import { useApprovalsSync } from '../hooks/useApprovalsSync';

import { ProfilePage } from './ProfilePage';
import OnboardingScreen from './OnboardingScreen';
import {
  PersonalScreen,
  SavingsScreen,
  InvestmentsScreen,
  FamilyGraphScreen,
  BusinessGraphScreen
} from './WorkspaceScreens';
import PersonaDashboard from './PersonaDashboard';
import ReceiveMoneyModal from './ReceiveMoneyModal';
import SecurityControlsModal from './SecurityControlsModal';
import ContextDebugModal from './ContextDebugModal';
import AssistantModal from './AssistantModal';
import QRScanner from './QRScanner';
import AmountPage from './AmountPage';
import PinPage from './PinPage';
import ProcessingPage from './ProcessingPage';
import PaymentSuccess from './PaymentSuccess';
import TransactionHistoryModal from './TransactionHistoryModal';
import InfrastructureConsoleModal from './InfrastructureConsoleModal';

const STORAGE_KEY_LEDGERS = 'finos_profile_ledgers_v3';
const STORAGE_KEY_STUDENT_PROFILE = 'finos_active_student_profile_v1';
const STORAGE_KEY_ONBOARDED_USER = 'finos_onboarded_user_v1';
const STORAGE_KEY_THEME = 'finos_theme_v1';

const NAMED_PERSONA_PATHS = {
  '/ramesh': {
    profileId: 'ramesh',
    personaId: 'professional',
    name: 'Ramesh Kumar',
    ageGroup: 'above_18',
    occupation: 'Field Sales Executive',
    businessName: '',
    enabledSpaces: { personal: true, family: false, business: false, investments: false }
  },
  '/ashok': {
    profileId: 'ashok',
    personaId: 'professional',
    name: 'Ashok Verma',
    ageGroup: 'above_18',
    occupation: 'Retired Bank Officer',
    businessName: '',
    enabledSpaces: { personal: true, family: false, business: false, investments: false }
  },
  '/vikram': {
    profileId: 'vikram',
    personaId: 'professional',
    name: 'Vikram Sharma',
    ageGroup: 'above_18',
    occupation: 'Senior Product Architect',
    businessName: '',
    enabledSpaces: { personal: true, family: true, business: false, investments: true }
  },
  '/velraj': {
    profileId: 'velraj',
    personaId: 'business',
    name: 'Velraj Nair',
    ageGroup: 'above_18',
    occupation: 'Retail & Wholesale Founder',
    businessName: 'Velraj Retail & Supply',
    enabledSpaces: { personal: true, family: true, business: true, investments: true }
  }
};

function resolveNamedRoutePersona() {
  if (typeof window === 'undefined') return null;
  const path = window.location.pathname.toLowerCase();
  for (const [prefix, meta] of Object.entries(NAMED_PERSONA_PATHS)) {
    if (path === prefix || path.startsWith(`${prefix}/`)) {
      return { onboarded: true, ...meta };
    }
  }
  return null;
}

const ALL_PROFILE_IDS = [
  'teenager',
  'student_hostel',
  'student_dayscholar',
  'professional',
  'parent',
  'business',
  'ramesh',
  'ashok',
  'vikram',
  'velraj'
];

function buildInitialLedgerForProfile(profileId) {
  if (profileId === 'student_hostel' || profileId === 'student_dayscholar') {
    const sp = STUDENT_DEMO_PROFILES[profileId];
    return {
      balancePaise: toPaise(sp.initialBalance),
      transactions: sp.initialTransactions.map((t) =>
        normalizeClientTransaction({ ...t, idSeeded: true }, profileId)
      ),
      moduleState: {
        goalBoosts: {},
        settledSplits: Object.fromEntries((sp.moduleOverrides?.settledSplitIds || []).map((id) => [id, true])),
        collectedInvoices: {},
        approvalStatuses: {},
        teenExtraRequests: []
      }
    };
  }

  const cfg = PERSONA_CONFIGS[profileId] || PERSONA_CONFIGS.professional;
  return {
    balancePaise: toPaise(cfg.profile.initialBalance),
    transactions: cfg.initialTransactions.map((t) =>
      normalizeClientTransaction({ ...t, idSeeded: true }, profileId)
    ),
    moduleState: {
      goalBoosts: {},
      settledSplits: {},
      collectedInvoices: {},
      approvalStatuses: {},
      teenExtraRequests: []
    }
  };
}

function buildInitialLedgers() {
  const map = {};
  ALL_PROFILE_IDS.forEach((id) => {
    map[id] = buildInitialLedgerForProfile(id);
  });
  return map;
}

export default function MockPayment() {
  const routePersona = resolveNamedRoutePersona();
  const [onboardedUser, setOnboardedUser] = useState(() => {
    if (routePersona) return routePersona;
    if (typeof window === 'undefined') return null;
    try {
      const saved = localStorage.getItem(STORAGE_KEY_ONBOARDED_USER);
      return saved ? JSON.parse(saved) : null;
    } catch (_err) {
      return null;
    }
  });
  const [onboardingLoading, setOnboardingLoading] = useState(false);
  const [authError, setAuthError] = useState('');
  const [authUser, setAuthUser] = useState(null);
  const [workspaceScreen, setWorkspaceScreen] = useState(null); // 'personal' | 'savings' | 'investments' | 'family' | 'business' | null
  const [enabledSpaces, setEnabledSpaces] = useState(() => ({
    personal: true,
    family: routePersona ? routePersona.enabledSpaces.family : true,
    business: routePersona ? routePersona.enabledSpaces.business : true,
    investments: routePersona ? routePersona.enabledSpaces.investments : true
  }));

  const activeProfileId =
    onboardedUser?.profileId || (onboardedUser?.ageGroup === 'below_18' ? 'teenager' : 'professional');
  const activePersonaId =
    routePersona?.personaId || (onboardedUser?.ageGroup === 'below_18' ? 'teenager' : 'professional');
  const routeSlug = activeProfileId;

  const [activeStudentProfileId, setActiveStudentProfileId] = useState(() => {
    const saved = localStorage.getItem(STORAGE_KEY_STUDENT_PROFILE);
    return saved && STUDENT_DEMO_PROFILES[saved] ? saved : 'student_hostel';
  });

  const [backendProfile, setBackendProfile] = useState(null);

  const [ledgers, setLedgers] = useState(() => {
    const saved = localStorage.getItem(STORAGE_KEY_LEDGERS);
    if (saved) {
      try {
        const parsed = JSON.parse(saved);
        const defaults = buildInitialLedgers();
        ALL_PROFILE_IDS.forEach((id) => {
          if (!parsed[id] || typeof parsed[id].balancePaise !== 'number') {
            parsed[id] = defaults[id];
          }
        });
        return parsed;
      } catch (_e) {
        // fallback to defaults
      }
    }
    return buildInitialLedgers();
  });

  // Navigation & Flow States
  const [paymentStep, setPaymentStep] = useState('idle');
  const [navTab, setNavTab] = useState('home');
  const [highlightedModuleId, setHighlightedModuleId] = useState(null);

  // Active Payment Context (Captures originating profile & unique payment ID)
  const [selectedMerchant, setSelectedMerchant] = useState(null);
  const [pendingActionMeta, setPendingActionMeta] = useState(null);
  const [paymentData, setPaymentData] = useState({
    amount: 0,
    note: '',
    originProfileId: null,
    paymentAttemptId: null
  });
  const [lastTransaction, setLastTransaction] = useState(null);
  const completedPaymentIdsRef = useRef(new Set());

  // Presentation & Modal Controls
  const [isMuted, setIsMuted] = useState(false);
  const [isFlipped, setIsFlipped] = useState(() => {
    if (typeof localStorage === 'undefined') return false;
    return localStorage.getItem('finos_upside_down') === '1';
  });
  const [themeMode, setThemeMode] = useState(() => {
    if (typeof localStorage === 'undefined') return 'light';
    return localStorage.getItem(STORAGE_KEY_THEME) === 'dark' ? 'dark' : 'light';
  });
  const [upiCopied, setUpiCopied] = useState(false);
  const [isHistoryOpen, setIsHistoryOpen] = useState(false);
  const [isReceiveOpen, setIsReceiveOpen] = useState(false);
  const [isSecurityOpen, setIsSecurityOpen] = useState(false);
  const [isInspectorOpen, setIsInspectorOpen] = useState(false);
  const [isAssistantOpen, setIsAssistantOpen] = useState(false);
  const [isInfraOpen, setIsInfraOpen] = useState(false);
  const [forecastRefreshKey, setForecastRefreshKey] = useState(0);
  const [toastMsg, setToastMsg] = useState(null);

  const personaConfig = getPersonaConfig(activePersonaId);
  const activeLedger = ledgers[activeProfileId] || buildInitialLedgerForProfile(activeProfileId);
  const activeBalanceRupees = fromPaise(activeLedger.balancePaise);

  // Backend Financial Context Engine & Real-Time Approvals Hooks
  const {
    dashboard,
    source: contextSource,
    loading: contextLoading,
    refresh: refreshContext,
    trackEvent,
    syncSnapshot,
    togglePinFeature
  } = useFinancialContext(activeProfileId, activePersonaId);

  const { approvals, refreshApprovals } = useApprovalsSync(activeProfileId);

  // Restore authenticated session or establish isolated demo session on named demo routes
  useEffect(() => {
    let cancelled = false;
    async function syncSession() {
      if (namedRoutePersona?.profileId) {
        try {
          const res = await finosApi.demoLogin(namedRoutePersona.profileId);
          if (!cancelled && res?.user) setAuthUser(res.user);
        } catch (_err) {
          // Offline fallback
        }
        return;
      }
      try {
        const me = await finosApi.getMe();
        if (!cancelled && me?.user) {
          setAuthUser(me.user);
          const firstPid = me.user.authorizedProfileIds?.[0];
          if (firstPid) {
            setOnboardedUser((prev) =>
              prev?.profileId === firstPid
                ? prev
                : {
                    onboarded: true,
                    profileId: firstPid,
                    name: me.user.displayName,
                    ageGroup: 'above_18',
                    occupation: me.user.isDemo ? 'Demo Member' : 'FinOS Member',
                    isDemo: me.user.isDemo
                  }
            );
          }
        }
      } catch (_err) {
        // Not signed in yet
      }
    }
    syncSession();
    return () => {
      cancelled = true;
    };
  }, []);

  // Hydrate persistent state from Supabase PostgreSQL backend
  useEffect(() => {
    let cancelled = false;
    if (!onboardedUser) {
      return () => {
        cancelled = true;
      };
    }

    finosApi
      .fetchProfile(activeProfileId)
      .then((res) => {
        if (cancelled || !res?.profile) return;
        const prof = res.profile;
        setBackendProfile(prof);
        if (prof.identity?.enabledSpaces) {
          setEnabledSpaces({
            personal: true,
            family: false,
            business: false,
            investments: false,
            ...prof.identity.enabledSpaces
          });
        }
        const snap = prof.financialSnapshot;
        if (snap && typeof snap.balancePaise === 'number') {
          setLedgers((prev) => {
            const curr = prev[activeProfileId] || buildInitialLedgerForProfile(activeProfileId);
            const normalizedTxns = Array.isArray(snap.transactions)
              ? snap.transactions.map((t) => normalizeClientTransaction(t, activeProfileId))
              : curr.transactions;
            return {
              ...prev,
              [activeProfileId]: {
                ...curr,
                balancePaise: snap.balancePaise,
                transactions: normalizedTxns
              }
            };
          });
        }
      })
      .catch(() => {});

    return () => {
      cancelled = true;
    };
  }, [activeProfileId, onboardedUser]);

  const handleCompleteOnboarding = async ({ mode = 'demo', email, password, name, ageGroup, occupation, businessName, profileId }) => {
    setOnboardingLoading(true);
    setAuthError('');
    try {
      let res;
      if (mode === 'register') {
        res = await finosApi.register({
          email,
          password,
          displayName: name,
          occupation,
          ageGroup
        });
      } else if (mode === 'login') {
        res = await finosApi.login({ email, password });
      } else {
        const targetDemoId = profileId || (ageGroup === 'below_18' ? 'teenager' : 'professional');
        res = await finosApi.demoLogin(targetDemoId);
      }

      const verifiedUser = res?.user;
      const resolvedPid = verifiedUser?.authorizedProfileIds?.[0] || profileId || 'professional';
      setAuthUser(verifiedUser || null);
      const userObj = {
        onboarded: true,
        profileId: resolvedPid,
        name: verifiedUser?.displayName || name || 'FinOS Member',
        ageGroup: ageGroup || 'above_18',
        occupation: occupation || 'FinOS Member',
        businessName: businessName || 'My Workspace',
        isDemo: Boolean(verifiedUser?.isDemo ?? mode === 'demo')
      };
      localStorage.setItem(STORAGE_KEY_ONBOARDED_USER, JSON.stringify(userObj));
      setOnboardedUser(userObj);
      setWorkspaceScreen(null);
      setNavTab('home');
    } catch (err) {
      if (mode === 'login' || mode === 'register') {
        setAuthError(err.message || 'Authentication failed');
      } else {
        const targetProfileId = ageGroup === 'below_18' ? 'teenager' : 'professional';
        const userObj = {
          onboarded: true,
          profileId: targetProfileId,
          name: name || 'Demo User',
          ageGroup: ageGroup || 'above_18',
          occupation: occupation || 'Demo Member',
          businessName: businessName || 'Demo Workspace',
          isDemo: true
        };
        localStorage.setItem(STORAGE_KEY_ONBOARDED_USER, JSON.stringify(userObj));
        setOnboardedUser(userObj);
        setWorkspaceScreen(null);
        setNavTab('home');
      }
    } finally {
      setOnboardingLoading(false);
    }
  };

  const handleLogout = async () => {
    try {
      await finosApi.logout();
    } catch (_err) {
      // ignore
    }
    localStorage.removeItem(STORAGE_KEY_ONBOARDED_USER);
    setAuthUser(null);
    setOnboardedUser(null);
    setBackendProfile(null);
    setWorkspaceScreen(null);
    setNavTab('home');
    showToast('Signed out safely');
  };

  useEffect(() => {
    localStorage.setItem(STORAGE_KEY_STUDENT_PROFILE, activeStudentProfileId);
  }, [activeStudentProfileId]);

  useEffect(() => {
    localStorage.setItem(STORAGE_KEY_LEDGERS, JSON.stringify(ledgers));
  }, [ledgers]);

  useEffect(() => {
    localStorage.setItem('finos_upside_down', isFlipped ? '1' : '0');
  }, [isFlipped]);

  const showToast = useCallback((msg) => {
    setToastMsg(msg);
    setTimeout(() => {
      setToastMsg((curr) => (curr === msg ? null : curr));
    }, 2800);
  }, []);

  const toggleMute = () => {
    const next = !isMuted;
    setIsMuted(next);
    soundFx.setMuted(next);
  };

  const toggleFlip = () => {
    soundFx.playKeypadClick();
    setIsFlipped((prev) => !prev);
  };

  // Helper to push validated demo snapshot to backend context engine
  const pushDemoSnapshot = useCallback(
    (profileId, nextLedger) => {
      const cfg = getPersonaConfig(
        profileId.startsWith('student') ? 'student' : profileId
      );
      const completedTxns = (nextLedger.transactions || [])
        .map((t) => ({
          txnId: t.txnId,
          amountPaise: typeof t.amountPaise === 'number' ? t.amountPaise : toPaise(t.amount),
          type: t.type === 'credit' || t.type === 'internal_transfer' ? t.type : 'debit',
          status: t.status === 'completed' ? 'successful' : t.status || 'successful',
          category: t.category || 'General',
          entityId: t.entityId || t.entityType || 'personal',
          entityType: t.entityType || t.entityId || 'personal',
          paymentSource: t.paymentSource || 'finos',
          bankAccountId: t.bankAccountId,
          bankAccountLabel: t.bankAccountLabel,
          note: t.note || '',
          timestamp: t.timestamp,
          utr: t.utr,
          originalTxnId: t.originalTxnId || null,
          refundedByTxnId: t.refundedByTxnId || null,
          merchant: t.merchant
            ? { name: t.merchant.name, upiId: t.merchant.upiId }
            : undefined
        }));

      const modulesSnapshot = {};
      if (profileId === 'teenager') {
        const spent = (nextLedger.transactions || [])
          .filter((t) => t.type === 'debit' && !t.idSeeded && (t.status === 'successful' || t.status === 'completed'))
          .reduce((s, t) => s + Number(t.amount || 0), 0);
        const modLimit = cfg.modules.find((m) => m.id === 'spending_limit')?.data;
        const modGoals = cfg.modules.find((m) => m.id === 'savings_goals')?.data;
        const modApprovals = cfg.modules.find((m) => m.id === 'parental_approvals')?.data;
        modulesSnapshot.spendingLimit = {
          limit: modLimit.limit,
          spent: modLimit.baseSpent + spent,
          approvalThreshold: modLimit.approvalThreshold
        };
        modulesSnapshot.savingsGoals = modGoals.goals.map((g) => ({
          id: g.id,
          title: g.title,
          target: g.target,
          saved: g.saved + (nextLedger.moduleState.goalBoosts?.[g.id] || 0)
        }));
        modulesSnapshot.parentalApprovals = [
          ...(nextLedger.moduleState.teenExtraRequests || []),
          ...modApprovals.requests
        ].map((r) => ({
          ...r,
          status: nextLedger.moduleState.approvalStatuses?.[r.id] || r.status
        }));
      } else if (profileId.startsWith('student')) {
        const sp = STUDENT_DEMO_PROFILES[profileId];
        const foodBase = sp.moduleOverrides.foodBudget.baseSpent;
        const foodExtra = (nextLedger.transactions || [])
          .filter(
            (t) =>
              t.type === 'debit' &&
              !t.idSeeded &&
              (t.status === 'successful' || t.status === 'completed') &&
              /food|canteen|cafeteria|catering/i.test(`${t.category || ''} ${t.merchant?.name || ''}`)
          )
          .reduce((s, t) => s + Number(t.amount || 0), 0);
        const travelExtra = (nextLedger.transactions || [])
          .filter(
            (t) =>
              t.type === 'debit' &&
              !t.idSeeded &&
              (t.status === 'successful' || t.status === 'completed') &&
              /travel|metro|fuel|transport/i.test(`${t.category || ''} ${t.merchant?.name || ''}`)
          )
          .reduce((s, t) => s + Number(t.amount || 0), 0);
        const modSplits = cfg.modules.find((m) => m.id === 'split_bills')?.data;
        modulesSnapshot.foodBudget = {
          budget: sp.moduleOverrides.foodBudget.budget,
          spent: foodBase + foodExtra
        };
        modulesSnapshot.travelPass = {
          metroBalance: sp.moduleOverrides.travelPass.metroBalance + travelExtra,
          monthlyTravelCap: sp.moduleOverrides.travelPass.monthlyTravelCap,
          travelSpent: sp.moduleOverrides.travelPass.travelSpent + travelExtra
        };
        modulesSnapshot.splits = modSplits.splits.map((s) => ({
          ...s,
          settled: Boolean(nextLedger.moduleState.settledSplits?.[s.id])
        }));
      } else if (profileId === 'parent') {
        const modApprovals = cfg.modules.find((m) => m.id === 'child_approvals')?.data;
        modulesSnapshot.childApprovals = [
          ...(nextLedger.moduleState.teenExtraRequests || []),
          ...modApprovals.requests
        ].map((r) => ({
          ...r,
          status: nextLedger.moduleState.approvalStatuses?.[r.id] || r.status
        }));
      } else if (profileId === 'business') {
        const modInvs = cfg.modules.find((m) => m.id === 'invoices_pending')?.data;
        modulesSnapshot.invoices = modInvs.invoices.map((inv) => ({
          ...inv,
          overdue: inv.status.toLowerCase().includes('overdue'),
          collected: Boolean(nextLedger.moduleState.collectedInvoices?.[inv.id])
        }));
      }

      syncSnapshot({
        balancePaise: nextLedger.balancePaise,
        transactions: completedTxns,
        modules: modulesSnapshot
      });
    },
    [syncSnapshot]
  );

  const resetInFlightPayment = () => {
    setSelectedMerchant(null);
    setPendingActionMeta(null);
    setPaymentData({ amount: 0, note: '', originProfileId: null, paymentAttemptId: null });
    setPaymentStep('idle');
  };

  const handleSaveProfileSettings = async (patch) => {
    const res = await finosApi.updateProfileSettings(activeProfileId, patch);
    if (res?.profile) {
      setBackendProfile(res.profile);
    }
    refreshContext();
    refreshApprovals();
    return res?.profile;
  };

  const handleToggleSpace = async (spaceKey) => {
    soundFx.playKeypadClick();
    const nextSpaces = {
      ...enabledSpaces,
      [spaceKey]: !enabledSpaces[spaceKey]
    };
    setEnabledSpaces(nextSpaces);
    if (workspaceScreen === spaceKey && !nextSpaces[spaceKey]) {
      setWorkspaceScreen(null);
    }
    try {
      await finosApi.updateProfileSettings(activeProfileId, { enabledSpaces: nextSpaces });
      showToast(`${spaceKey.charAt(0).toUpperCase() + spaceKey.slice(1)} ${nextSpaces[spaceKey] ? 'enabled' : 'hidden'} in bottom bar`);
    } catch (_err) {
      // local state still reflects preference
    }
  };

  const handleTogglePinAndSync = async (featureId) => {
    const nextPinned = await togglePinFeature(featureId);
    if (Array.isArray(nextPinned)) {
      setBackendProfile((prev) =>
        prev
          ? {
              ...prev,
              intent: {
                ...(prev.intent || {}),
                pinnedFeatures: nextPinned
              }
            }
          : prev
      );
    }
  };

  const handleSelectStudentProfile = (studentProfileId) => {
    if (!STUDENT_DEMO_PROFILES[studentProfileId]) return;
    soundFx.playKeypadClick();
    setActiveStudentProfileId(studentProfileId);
    setHighlightedModuleId(null);
    resetInFlightPayment();
  };

  const handleStartScan = () => {
    soundFx.playKeypadClick();
    setSelectedMerchant(null);
    setPendingActionMeta(null);
    setPaymentStep('scan');
    trackEvent('feature_opened', 'scan_pay', { source: 'navigation' });
  };

  const handleQuickDemo = (merchant) => {
    soundFx.playScanBeep();
    setSelectedMerchant(merchant || personaConfig.merchants[0]);
    setPendingActionMeta(null);
    setPaymentStep('amount');
  };

  const handleSelectMerchant = (merchant) => {
    setSelectedMerchant(merchant);
    setPendingActionMeta(null);
    setPaymentStep('amount');
  };

  // Trigger simulated UPI payment from a persona module
  const handleTriggerModulePayment = (item) => {
    if (item.splitId && activeLedger.moduleState?.settledSplits?.[item.splitId]) {
      showToast('This split bill has already been settled.');
      return;
    }
    soundFx.playScanBeep();
    setSelectedMerchant({
      id: item.id || `mod_${Date.now()}`,
      name: item.name,
      upiId: item.upiId,
      category: item.category || 'UPI Payment',
      verified: true,
      avatarBg: item.avatarBg || personaConfig.theme.heroGradient,
      initial: item.initial || item.name.charAt(0),
      defaultAmount: item.amount,
      note: item.note || '',
      boundApproval: item.boundApproval || null
    });
    setPendingActionMeta(item.splitId ? { splitId: item.splitId } : null);
    setWorkspaceScreen(null);
    setPaymentStep('amount');
  };

  // Step 2 -> Step 3 (captures originating profile + unique attempt ID + optional approval binding)
  const handleAmountProceed = ({
    amount,
    note,
    approvalId = null,
    paymentIntentId = null,
    categorization = null,
    bankAccountId = null,
    bankAccountLabel = null
  }) => {
    const attemptId = `pay_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
    setPaymentData({
      amount,
      note,
      originProfileId: activeProfileId,
      paymentAttemptId: attemptId,
      approvalId,
      paymentIntentId,
      categorization,
      bankAccountId,
      bankAccountLabel
    });
    setPaymentStep('pin');
  };

  // Launch real installed UPI app (`upi://pay?...`) while recording pending ledger entry
  const handleLaunchRealUpiIntent = async ({
    amount,
    note,
    approvalId = null,
    paymentIntentId = null,
    categorization = null,
    bankAccountId = null,
    bankAccountLabel = null
  }) => {
    const debitPaise = toPaise(amount);
    if (debitPaise <= 0 || !selectedMerchant?.upiId) {
      throw new Error('Invalid UPI recipient or amount.');
    }

    if (activeProfileId === 'teenager' && debitPaise > toPaise(500) && !approvalId) {
      throw new Error('Parental approval is required for payments above ₹500.');
    }

    const txnId = generateDemoTxnId();
    const utr = generateDemoUtr();
    const attemptId = `upi_intent_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
    const inferredCategory = categorization?.category || selectedMerchant?.category || 'UPI Transfer';
    const inferredEntity =
      categorization?.entityType || (activeProfileId === 'business' ? 'business' : 'personal');

    const pendingTxn = normalizeClientTransaction(
      {
        txnId,
        utr,
        amount: fromPaise(debitPaise),
        amountPaise: debitPaise,
        type: 'debit',
        status: 'pending',
        paymentSource: 'finos',
        paymentMethod: 'UPI_INTENT',
        bankAccountId,
        bankAccountLabel,
        idempotencyKey: attemptId,
        category: inferredCategory,
        entityId: inferredEntity,
        entityType: inferredEntity,
        merchant: selectedMerchant,
        note: note || 'External UPI App payment',
        timestamp: new Date().toISOString(),
        balanceApplied: false,
        ingestionSource: 'real_upi_intent'
      },
      activeProfileId
    );

    let updatedLedger = null;
    setLedgers((prev) => {
      const curr = prev[activeProfileId];
      if (!curr) return prev;
      updatedLedger = {
        ...curr,
        transactions: [pendingTxn, ...curr.transactions]
      };
      return { ...prev, [activeProfileId]: updatedLedger };
    });

    try {
      await finosApi.createTransaction(activeProfileId, {
        txnId: pendingTxn.txnId,
        type: 'debit',
        amountPaise: pendingTxn.amountPaise,
        paymentSource: 'finos',
        bankAccountId: pendingTxn.bankAccountId,
        category: pendingTxn.category,
        entityId: pendingTxn.entityId,
        note: pendingTxn.note,
        status: 'pending',
        paymentMethod: 'UPI_INTENT',
        idempotencyKey: pendingTxn.idempotencyKey,
        merchant: {
          id: selectedMerchant.id,
          name: selectedMerchant.name,
          upiId: selectedMerchant.upiId,
          category: selectedMerchant.category
        }
      });
    } catch (_err) {
      if (updatedLedger) {
        pushDemoSnapshot(activeProfileId, updatedLedger);
      }
    }

    const deepLink = buildUpiDeepLink({
      upiId: selectedMerchant.upiId,
      name: selectedMerchant.name,
      amount: fromPaise(debitPaise),
      note: note || 'FinOS UPI',
      txnRef: utr
    });

    trackEvent('feature_opened', 'scan_pay', {
      source: 'real_upi_intent',
      amount,
      paymentIntentId
    });

    return { txn: pendingTxn, deepLink };
  };

  const handleResolveRealUpi = async (txn, nextStatus) => {
    if (!txn) return;
    const amountPaise = typeof txn.amountPaise === 'number' ? txn.amountPaise : toPaise(txn.amount);
    const canDeductFromDemo = amountPaise <= activeLedger.balancePaise;

    if (nextStatus === 'successful' && canDeductFromDemo) {
      await handleTransitionStatus(txn, 'successful');
      setLastTransaction({ ...txn, status: 'successful' });
      setPaymentStep('success');
      return;
    }

    if (nextStatus === 'successful') {
      // Paid externally via real bank app with amount > local demo funds: mark receipt locally without clamping
      const ts = new Date().toISOString();
      setLedgers((prev) => {
        const curr = prev[activeProfileId];
        if (!curr) return prev;
        const nextTxns = curr.transactions.map((t) =>
          t.txnId === txn.txnId
            ? {
                ...t,
                status: 'successful',
                balanceApplied: false,
                statusHistory: [
                  ...(t.statusHistory || []),
                  { status: 'successful', timestamp: ts, reason: 'Settled via external UPI app' }
                ]
              }
            : t
        );
        return { ...prev, [activeProfileId]: { ...curr, transactions: nextTxns } };
      });
      soundFx.playSuccessChime();
      setLastTransaction({ ...txn, status: 'successful' });
      setPaymentStep('success');
      return;
    }

    await handleTransitionStatus(txn, 'cancelled');
    showToast('External UPI payment cancelled');
  };

  const handleCreatePostPaymentSplit = ({
    transaction,
    splitCount,
    participants = [],
    perPersonAmount
  }) => {
    soundFx.playKeypadClick();
    const splitRecord = {
      id: `split_post_${Date.now()}`,
      txnId: transaction.txnId,
      merchantName: transaction.merchant?.name || 'UPI Payee',
      totalAmount: transaction.amount,
      splitCount,
      participants,
      perPersonAmount,
      createdAt: new Date().toISOString()
    };

    setLedgers((prev) => {
      const curr = prev[activeProfileId];
      if (!curr) return prev;
      const existingSplits = curr.moduleState?.createdSplits || [];
      return {
        ...prev,
        [activeProfileId]: {
          ...curr,
          moduleState: {
            ...curr.moduleState,
            createdSplits: [splitRecord, ...existingSplits]
          }
        }
      };
    });

    trackEvent('split_created', 'split_bills', {
      txnId: transaction.txnId,
      splitCount,
      perPersonAmount
    });
    showToast(`Split ₹${formatINR(transaction.amount)} across ${splitCount} (₹${formatINR(perPersonAmount)} each)`);
  };

  // Step 3 -> Step 4
  const handlePinSuccess = () => {
    setPaymentStep('processing');
  };

  // Step 4 -> Step 5 (Strictly idempotent, integer paise, profile-locked, revalidates mandatory restrictions)
  const handleProcessingComplete = useCallback(async () => {
    const attemptId = paymentData.paymentAttemptId;
    const originId = paymentData.originProfileId || activeProfileId;

    if (!attemptId || completedPaymentIdsRef.current.has(attemptId)) {
      return; // Prevent duplicate completion callbacks
    }
    completedPaymentIdsRef.current.add(attemptId);

    const debitPaise = toPaise(paymentData.amount);
    if (debitPaise <= 0) {
      showToast('Invalid payment amount.');
      setPaymentStep('idle');
      return;
    }

    // Revalidate Teenager mandatory parental restriction at simulated completion
    if (originId === 'teenager' && debitPaise > toPaise(500)) {
      if (!paymentData.approvalId || !paymentData.paymentIntentId) {
        soundFx.playErrorBeep();
        showToast('Restricted payment blocked: parental approval required.');
        setPaymentStep('idle');
        return;
      }
      try {
        await finosApi.completeApproval(paymentData.approvalId, {
          merchantUpiId: selectedMerchant?.upiId || '',
          amountPaise: debitPaise,
          paymentIntentId: paymentData.paymentIntentId,
          txnId: `TXN-APR-${Date.now()}`
        });
        refreshApprovals();
      } catch (err) {
        soundFx.playErrorBeep();
        showToast(err.message || 'Parental approval could not be verified.');
        setPaymentStep('idle');
        return;
      }
    }

    let rejectedReason = null;
    let updatedLedgerForSync = null;

    const inferredCategory =
      paymentData.categorization?.category || selectedMerchant?.category || 'UPI Transfer';
    const inferredEntity =
      paymentData.categorization?.entityType ||
      (originId === 'business' ? 'business' : 'personal');

    const newTxn = normalizeClientTransaction(
      {
        txnId: generateDemoTxnId(),
        utr: generateDemoUtr(),
        amount: fromPaise(debitPaise),
        amountPaise: debitPaise,
        type: 'debit',
        status: 'successful',
        paymentSource: 'finos',
        paymentMethod: 'UPI_QR',
        bankAccountId: paymentData.bankAccountId,
        bankAccountLabel: paymentData.bankAccountLabel,
        idempotencyKey: attemptId,
        category: inferredCategory,
        entityId: inferredEntity,
        entityType: inferredEntity,
        ambiguous: Boolean(paymentData.categorization?.ambiguous),
        merchant: selectedMerchant,
        note: paymentData.note,
        timestamp: new Date().toISOString(),
        ingestionSource: 'finos_demo_checkout'
      },
      originId
    );

    setLedgers((prev) => {
      const current = prev[originId];
      if (!current) {
        rejectedReason = 'Origin profile not found.';
        return prev;
      }

      if (debitPaise > current.balancePaise) {
        rejectedReason = 'Insufficient demo balance. Payment rejected.';
        return prev;
      }

      if (pendingActionMeta?.splitId && current.moduleState?.settledSplits?.[pendingActionMeta.splitId]) {
        rejectedReason = 'Split bill was already settled.';
        return prev;
      }

      let nextBalancePaise = subtractPaise(current.balancePaise, debitPaise);
      const nextModuleState = { ...current.moduleState };
      if (pendingActionMeta?.splitId) {
        nextModuleState.settledSplits = {
          ...nextModuleState.settledSplits,
          [pendingActionMeta.splitId]: true
        };
      }
      if (pendingActionMeta?.emiId) {
        nextModuleState.settledEmis = {
          ...(nextModuleState.settledEmis || {}),
          [pendingActionMeta.emiId]: true
        };
      }
      if (pendingActionMeta?.billId) {
        nextModuleState.settledBills = {
          ...(nextModuleState.settledBills || {}),
          [pendingActionMeta.billId]: true
        };
      }
      if (pendingActionMeta?.expenseId) {
        nextModuleState.settledExpenses = {
          ...(nextModuleState.settledExpenses || {}),
          [pendingActionMeta.expenseId]: true
        };
      }
      if (pendingActionMeta?.sipFundId) {
        nextModuleState.sipAdditions = {
          ...(nextModuleState.sipAdditions || {}),
          [pendingActionMeta.sipFundId]:
            ((nextModuleState.sipAdditions || {})[pendingActionMeta.sipFundId] || 0) +
            fromPaise(debitPaise)
        };
      }

      let extraTxns = [];
      const roundRule = nextModuleState.roundUpRule;
      if (roundRule?.enabled && inferredEntity !== 'internal_transfer') {
        const roundTo = Number(roundRule.roundTo || 10);
        const paidRupees = fromPaise(debitPaise);
        const rem = paidRupees % roundTo;
        const spare = rem > 0 ? Math.round((roundTo - rem) * 100) / 100 : 0;
        const sparePaise = toPaise(spare);
        const targetGoalId = roundRule.targetGoalId || 'sav_emerg';
        if (spare > 0 && sparePaise > 0 && nextBalancePaise >= sparePaise) {
          nextBalancePaise = subtractPaise(nextBalancePaise, sparePaise);
          nextModuleState.goalBoosts = {
            ...(nextModuleState.goalBoosts || {}),
            [targetGoalId]: ((nextModuleState.goalBoosts || {})[targetGoalId] || 0) + spare
          };
          extraTxns = [
            normalizeClientTransaction(
              {
                txnId: generateDemoTxnId(),
                utr: generateDemoUtr(),
                amount: spare,
                type: 'internal_transfer',
                status: 'successful',
                paymentSource: 'finos',
                paymentMethod: 'ROUND_UP_VAULT',
                category: 'Savings Round-Up',
                entityId: 'internal_transfer',
                merchant: {
                  id: `goal_${targetGoalId}`,
                  name: 'Round-Up Auto-Save Vault',
                  upiId: 'roundup.vault@mockbank',
                  initial: 'R'
                },
                timestamp: new Date().toISOString(),
                note: `Auto-saved spare change from ₹${paidRupees}`
              },
              originId
            )
          ];
        }
      }

      const nextLedger = {
        ...current,
        balancePaise: nextBalancePaise,
        transactions: [...extraTxns, newTxn, ...current.transactions],
        moduleState: nextModuleState
      };
      updatedLedgerForSync = nextLedger;

      return {
        ...prev,
        [originId]: nextLedger
      };
    });

    if (rejectedReason) {
      soundFx.playErrorBeep();
      showToast(rejectedReason);
      setPaymentStep('idle');
      return;
    }

    setLastTransaction(newTxn);
    setPendingActionMeta(null);
    setPaymentStep('success');
    setForecastRefreshKey((k) => k + 1);

    if (updatedLedgerForSync) {
      pushDemoSnapshot(originId, updatedLedgerForSync);
    }
    trackEvent('payment_completed', null, {
      category: newTxn.category,
      amount: newTxn.amount
    });
  }, [
    activeProfileId,
    paymentData,
    pendingActionMeta,
    selectedMerchant,
    showToast,
    pushDemoSnapshot,
    trackEvent,
    refreshApprovals
  ]);

  const handleBackToHome = () => {
    resetInFlightPayment();
    setNavTab('home');
  };

  // Handle Quick Actions
  const handleQuickAction = (action) => {
    soundFx.playKeypadClick();
    if (action.actionType === 'scan') {
      trackEvent('quick_action_selected', 'scan_pay', { actionId: action.id });
      handleStartScan();
      return;
    }
    if (action.actionType === 'receive') {
      trackEvent('quick_action_selected', 'receive_money', { actionId: action.id });
      setIsReceiveOpen(true);
      return;
    }
    if (action.actionType === 'module' && action.targetModuleId) {
      trackEvent('quick_action_selected', action.targetModuleId, { actionId: action.id });
      setNavTab('home');
      setHighlightedModuleId(action.targetModuleId);
      setTimeout(() => {
        const el = document.getElementById(`finos-module-${action.targetModuleId}`);
        if (el) el.scrollIntoView({ behavior: 'smooth', block: 'center' });
      }, 60);
      setTimeout(() => setHighlightedModuleId(null), 1800);
    }
  };

  // Interactive Persona Module Handlers (with integer paise & integrity guards)
  const handleBoostGoal = (goal) => {
    const boostPaise = toPaise(goal.boostAmount);
    if (boostPaise <= 0 || boostPaise > activeLedger.balancePaise) {
      soundFx.playErrorBeep();
      showToast('Insufficient balance for savings transfer.');
      return;
    }

    const currentBoosted = activeLedger.moduleState.goalBoosts?.[goal.id] || 0;
    if (goal.saved + currentBoosted >= goal.target) {
      showToast(`"${goal.title}" has already reached its target.`);
      return;
    }

    soundFx.playSuccessChime();
    const boostTxn = normalizeClientTransaction(
      {
        txnId: generateDemoTxnId(),
        utr: generateDemoUtr(),
        amount: goal.boostAmount,
        type: 'internal_transfer',
        status: 'successful',
        paymentSource: 'finos',
        paymentMethod: 'INTERNAL_VAULT',
        category: 'Savings Goal',
        entityId: 'internal_transfer',
        merchant: {
          id: `goal_${goal.id}`,
          name: `Savings Vault: ${goal.title}`,
          upiId: 'goals.vault@mockbank',
          avatarBg: personaConfig.theme.heroGradient,
          initial: 'G'
        },
        timestamp: new Date().toISOString(),
        note: 'Goal boost'
      },
      activeProfileId
    );

    let updatedLedger = null;
    setLedgers((prev) => {
      const curr = prev[activeProfileId];
      if (!curr || boostPaise > curr.balancePaise) return prev;
      const prevBoosts = curr.moduleState.goalBoosts || {};
      updatedLedger = {
        ...curr,
        balancePaise: subtractPaise(curr.balancePaise, boostPaise),
        transactions: [boostTxn, ...curr.transactions],
        moduleState: {
          ...curr.moduleState,
          goalBoosts: {
            ...prevBoosts,
            [goal.id]: (prevBoosts[goal.id] || 0) + goal.boostAmount
          }
        }
      };
      return {
        ...prev,
        [activeProfileId]: updatedLedger
      };
    });

    if (updatedLedger) {
      pushDemoSnapshot(activeProfileId, updatedLedger);
      setForecastRefreshKey((k) => k + 1);
    }
    trackEvent('savings_goal_updated', 'savings_goals', { goalId: goal.id, boostAmount: goal.boostAmount });
    showToast(`Boosted "${goal.title}" by ₹${goal.boostAmount}`);
  };

  const handleWithdrawGoal = (goal, amount) => {
    const withdrawAmount = Math.max(0, Math.round(Number(amount || 0)));
    if (!withdrawAmount) return;
    const withdrawPaise = toPaise(withdrawAmount);
    soundFx.playSuccessChime();

    const withdrawTxn = normalizeClientTransaction(
      {
        txnId: generateDemoTxnId(),
        utr: generateDemoUtr(),
        amount: withdrawAmount,
        type: 'credit',
        status: 'successful',
        paymentSource: 'finos',
        paymentMethod: 'INTERNAL_VAULT',
        category: 'Savings Withdrawal',
        entityId: 'internal_transfer',
        merchant: {
          id: `goal_${goal.id}`,
          name: `Vault Withdraw: ${goal.title}`,
          upiId: 'goals.vault@mockbank',
          initial: 'S'
        },
        timestamp: new Date().toISOString(),
        note: 'Withdrawn to liquid balance'
      },
      activeProfileId
    );

    let updatedLedger = null;
    setLedgers((prev) => {
      const curr = prev[activeProfileId];
      if (!curr) return prev;
      const prevBoosts = curr.moduleState.goalBoosts || {};
      updatedLedger = {
        ...curr,
        balancePaise: addPaise(curr.balancePaise, withdrawPaise),
        transactions: [withdrawTxn, ...curr.transactions],
        moduleState: {
          ...curr.moduleState,
          goalBoosts: {
            ...prevBoosts,
            [goal.id]: (prevBoosts[goal.id] || 0) - withdrawAmount
          }
        }
      };
      return { ...prev, [activeProfileId]: updatedLedger };
    });

    if (updatedLedger) {
      pushDemoSnapshot(activeProfileId, updatedLedger);
      setForecastRefreshKey((k) => k + 1);
    }
    trackEvent('savings_goal_updated', 'savings_goals', { goalId: goal.id, withdrawAmount });
    showToast(`Withdrew ₹${formatINR(withdrawAmount)} from "${goal.title}"`);
  };

  const handleCreateGoal = ({ title, target, boostAmount }) => {
    soundFx.playKeypadClick();
    const newGoal = {
      id: `sav_custom_${Date.now().toString(36)}`,
      title,
      target,
      saved: 0,
      boostAmount: boostAmount || 500
    };
    let updatedLedger = null;
    setLedgers((prev) => {
      const curr = prev[activeProfileId];
      if (!curr) return prev;
      const existing = Array.isArray(curr.moduleState?.customGoals) ? curr.moduleState.customGoals : [];
      updatedLedger = {
        ...curr,
        moduleState: {
          ...curr.moduleState,
          customGoals: [...existing, newGoal]
        }
      };
      return { ...prev, [activeProfileId]: updatedLedger };
    });
    if (updatedLedger) pushDemoSnapshot(activeProfileId, updatedLedger);
    showToast(`Created goal "${title}" (₹${formatINR(target)})`);
  };

  const handleUpdateRoundUp = (nextRule) => {
    soundFx.playKeypadClick();
    let updatedLedger = null;
    setLedgers((prev) => {
      const curr = prev[activeProfileId];
      if (!curr) return prev;
      updatedLedger = {
        ...curr,
        moduleState: {
          ...curr.moduleState,
          roundUpRule: nextRule
        }
      };
      return { ...prev, [activeProfileId]: updatedLedger };
    });
    if (updatedLedger) pushDemoSnapshot(activeProfileId, updatedLedger);
    showToast(nextRule.enabled ? `UPI Round-Up ON (nearest ₹${nextRule.roundTo})` : 'UPI Round-Up turned OFF');
  };

  const handleRedeemInvestment = async (fund, amount) => {
    const redeemAmount = Math.max(0, Math.round(Number(amount || 0)));
    if (!redeemAmount) return;
    const redeemPaise = toPaise(redeemAmount);
    soundFx.playSuccessChime();

    const redeemTxn = normalizeClientTransaction(
      {
        txnId: generateDemoTxnId(),
        utr: generateDemoUtr(),
        amount: redeemAmount,
        type: 'credit',
        status: 'successful',
        paymentSource: 'finos',
        paymentMethod: 'SIP_REDEEM',
        category: 'Investment Redemption',
        entityId: 'internal_transfer',
        merchant: {
          id: `inv_${fund.id}`,
          name: `Redeem: ${fund.name}`,
          upiId: fund.upiId || 'sip.redeem@mock',
          initial: 'I'
        },
        timestamp: new Date().toISOString(),
        note: 'Redeemed to liquid balance'
      },
      activeProfileId
    );

    let updatedLedger = null;
    setLedgers((prev) => {
      const curr = prev[activeProfileId];
      if (!curr) return prev;
      const prevAdds = curr.moduleState?.sipAdditions || {};
      updatedLedger = {
        ...curr,
        balancePaise: addPaise(curr.balancePaise, redeemPaise),
        transactions: [redeemTxn, ...curr.transactions],
        moduleState: {
          ...curr.moduleState,
          sipAdditions: {
            ...prevAdds,
            [fund.id]: (prevAdds[fund.id] || 0) - redeemAmount
          }
        }
      };
      return { ...prev, [activeProfileId]: updatedLedger };
    });

    if (updatedLedger) {
      pushDemoSnapshot(activeProfileId, updatedLedger);
      setForecastRefreshKey((k) => k + 1);
    }
    trackEvent('payment_completed', 'investments', { fundId: fund.id, redeemAmount });
    showToast(`Redeemed ₹${formatINR(redeemAmount)} from ${fund.name}`);
  };

  const handleCreateSipFund = ({ name, category, monthlySip }) => {
    soundFx.playKeypadClick();
    const newFund = {
      id: `inv_custom_${Date.now().toString(36)}`,
      name,
      upiId: `${name.toLowerCase().replace(/[^a-z0-9]/g, '').slice(0, 10) || 'sip'}@mock`,
      category: category || 'Index',
      value: 0,
      monthlySip,
      returnPct: '+12.5%'
    };
    let updatedLedger = null;
    setLedgers((prev) => {
      const curr = prev[activeProfileId];
      if (!curr) return prev;
      const existing = Array.isArray(curr.moduleState?.customFunds) ? curr.moduleState.customFunds : [];
      updatedLedger = {
        ...curr,
        moduleState: {
          ...curr.moduleState,
          customFunds: [...existing, newFund]
        }
      };
      return { ...prev, [activeProfileId]: updatedLedger };
    });
    if (updatedLedger) pushDemoSnapshot(activeProfileId, updatedLedger);
    showToast(`Started SIP "${name}" (₹${formatINR(monthlySip)}/mo)`);
  };

  const handleToggleSipPause = (fundId) => {
    soundFx.playKeypadClick();
    let updatedLedger = null;
    let nowPaused = false;
    setLedgers((prev) => {
      const curr = prev[activeProfileId];
      if (!curr) return prev;
      const prevPaused = curr.moduleState?.sipPaused || {};
      nowPaused = !prevPaused[fundId];
      updatedLedger = {
        ...curr,
        moduleState: {
          ...curr.moduleState,
          sipPaused: {
            ...prevPaused,
            [fundId]: nowPaused
          }
        }
      };
      return { ...prev, [activeProfileId]: updatedLedger };
    });
    if (updatedLedger) pushDemoSnapshot(activeProfileId, updatedLedger);
    showToast(nowPaused ? 'SIP paused' : 'SIP resumed');
  };

  const handleResolveApproval = async (req, decision) => {
    soundFx.playKeypadClick();
    try {
      await finosApi.resolveApproval(req.id, {
        actorProfileId: 'parent',
        decision
      });
      refreshApprovals();
    } catch (_err) {
      // Fallback local sync when offline
    }

    let updatedParent = null;
    setLedgers((prev) => {
      const parentCurr = prev.parent;
      const teenCurr = prev.teenager;
      const sharedStatuses = {
        ...(parentCurr.moduleState.approvalStatuses || {}),
        ...(teenCurr.moduleState.approvalStatuses || {}),
        [req.id]: decision
      };

      updatedParent = {
        ...parentCurr,
        moduleState: { ...parentCurr.moduleState, approvalStatuses: sharedStatuses }
      };

      return {
        ...prev,
        parent: updatedParent,
        teenager: {
          ...teenCurr,
          moduleState: { ...teenCurr.moduleState, approvalStatuses: sharedStatuses }
        }
      };
    });

    if (updatedParent) pushDemoSnapshot('parent', updatedParent);
    trackEvent('approval_resolved', 'child_approvals', { requestId: req.id, decision });
    showToast(`${req.item} ${decision}`);
  };

  const handleRequestPaymentApproval = async ({ paymentIntentId, merchant, amountPaise, note }) => {
    soundFx.playKeypadClick();
    try {
      const res = await finosApi.createApproval({
        teenProfileId: 'teenager',
        parentProfileId: 'parent',
        paymentIntentId,
        merchant: {
          id: merchant.id,
          name: merchant.name,
          upiId: merchant.upiId,
          category: merchant.category || 'General'
        },
        amountPaise,
        note
      });
      refreshApprovals();
      trackEvent('approval_requested', 'parental_approvals', {
        requestId: res.approval.requestId,
        amount: fromPaise(amountPaise)
      });
      showToast('Approval request sent to Parent Mode');
      return res.approval;
    } catch (_err) {
      handleRequestApproval(note || merchant.name, fromPaise(amountPaise));
      return null;
    }
  };

  const handleRequestApproval = async (item, amount) => {
    soundFx.playKeypadClick();
    const paymentIntentId = `intent_${Date.now()}`;
    try {
      const res = await finosApi.createApproval({
        teenProfileId: 'teenager',
        parentProfileId: 'parent',
        paymentIntentId,
        merchant: { id: 'teen_gadgets', name: 'TechGadgets Mock', upiId: 'techgadgets@mock', category: 'Gaming' },
        amountPaise: toPaise(amount),
        note: item
      });
      refreshApprovals();
      trackEvent('approval_requested', 'parental_approvals', { requestId: res.approval.requestId, amount });
      showToast('Approval request sent to Parent');
      return;
    } catch (_err) {
      // Fallback local queue
    }

    const newReqId = `req_${Date.now()}`;
    const newReq = {
      id: newReqId,
      childName: 'Aarav (Teen)',
      item,
      merchant: 'TechGadgets Mock',
      amount,
      status: 'pending',
      requestedAt: 'Just now'
    };

    let updatedTeen = null;
    setLedgers((prev) => {
      const teenCurr = prev.teenager;
      const parentCurr = prev.parent;
      updatedTeen = {
        ...teenCurr,
        moduleState: {
          ...teenCurr.moduleState,
          teenExtraRequests: [newReq, ...(teenCurr.moduleState.teenExtraRequests || [])]
        }
      };
      return {
        ...prev,
        teenager: updatedTeen,
        parent: {
          ...parentCurr,
          moduleState: {
            ...parentCurr.moduleState,
            teenExtraRequests: [newReq, ...(parentCurr.moduleState.teenExtraRequests || [])]
          }
        }
      };
    });

    if (updatedTeen) pushDemoSnapshot('teenager', updatedTeen);
    trackEvent('approval_requested', 'parental_approvals', { requestId: newReqId, amount });
    showToast('Approval request sent to Parent');
  };

  const handleCollectInvoice = (invoice) => {
    if (activeLedger.moduleState?.collectedInvoices?.[invoice.id]) {
      showToast(`Invoice ${invoice.id} was already collected.`);
      return;
    }

    const creditPaise = toPaise(invoice.amount);
    soundFx.playSuccessChime();
    const creditTxn = normalizeClientTransaction(
      {
        txnId: generateDemoTxnId(),
        utr: generateDemoUtr(),
        amount: invoice.amount,
        type: 'credit',
        status: 'successful',
        paymentSource: 'finos',
        category: 'Invoice Collection',
        entityId: 'business',
        merchant: {
          id: invoice.id,
          name: `${invoice.client} (${invoice.id})`,
          upiId: 'client.settlement@mock',
          avatarBg: 'linear-gradient(135deg, #10b981 0%, #059669 100%)',
          initial: invoice.client.charAt(0)
        },
        timestamp: new Date().toISOString(),
        note: 'Invoice payment collected'
      },
      activeProfileId
    );

    let updatedLedger = null;
    setLedgers((prev) => {
      const curr = prev[activeProfileId];
      if (!curr || curr.moduleState?.collectedInvoices?.[invoice.id]) {
        return prev; // Prevent duplicate collection
      }
      updatedLedger = {
        ...curr,
        balancePaise: addPaise(curr.balancePaise, creditPaise),
        transactions: [creditTxn, ...curr.transactions],
        moduleState: {
          ...curr.moduleState,
          collectedInvoices: {
            ...(curr.moduleState.collectedInvoices || {}),
            [invoice.id]: true
          }
        }
      };
      return {
        ...prev,
        [activeProfileId]: updatedLedger
      };
    });

    if (updatedLedger) {
      pushDemoSnapshot(activeProfileId, updatedLedger);
      setForecastRefreshKey((k) => k + 1);
    }
    trackEvent('invoice_collected', 'invoices_pending', { invoiceId: invoice.id, amount: invoice.amount });
    showToast(`Collected ₹${formatINR(invoice.amount)} from ${invoice.client}`);
  };

  const handleSimulateIncoming = async (amount, sourceLabel = null) => {
    const creditPaise = toPaise(amount);
    if (creditPaise <= 0) return;
    soundFx.playSuccessChime();

    const isBiz = Boolean(sourceLabel) || activeProfileId === 'velraj' || activeProfileId === 'business';
    const creditTxn = normalizeClientTransaction(
      {
        txnId: generateDemoTxnId(),
        utr: generateDemoUtr(),
        amount,
        type: 'credit',
        status: 'successful',
        paymentSource: 'finos',
        category: sourceLabel ? 'Sales' : 'QR Collection',
        entityId: isBiz ? 'business' : 'personal',
        merchant: {
          id: `in_${Date.now()}`,
          name: sourceLabel || 'QR Customer',
          upiId: 'customer.demo@mock',
          avatarBg: 'linear-gradient(135deg, #10b981 0%, #059669 100%)',
          initial: (sourceLabel || 'Q').charAt(0).toUpperCase()
        },
        timestamp: new Date().toISOString(),
        note: sourceLabel ? `Customer settlement: ${sourceLabel}` : 'Incoming UPI QR payment'
      },
      activeProfileId
    );

    let updatedLedger = null;
    setLedgers((prev) => {
      const curr = prev[activeProfileId];
      updatedLedger = {
        ...curr,
        balancePaise: addPaise(curr.balancePaise, creditPaise),
        transactions: [creditTxn, ...curr.transactions]
      };
      return {
        ...prev,
        [activeProfileId]: updatedLedger
      };
    });

    try {
      await finosApi.createTransaction(activeProfileId, {
        txnId: creditTxn.txnId,
        type: 'credit',
        amountPaise: creditTxn.amountPaise,
        paymentSource: 'finos',
        category: creditTxn.category,
        entityId: creditTxn.entityId,
        note: creditTxn.note,
        status: 'successful',
        paymentMethod: 'UPI_QR',
        idempotencyKey: creditTxn.idempotencyKey,
        merchant: creditTxn.merchant
      });
    } catch (_err) {
      if (updatedLedger) {
        pushDemoSnapshot(activeProfileId, updatedLedger);
      }
    }
    setForecastRefreshKey((k) => k + 1);
    trackEvent('payment_completed', 'receive_money', { type: 'credit', amount });
    showToast(`Received +₹${formatINR(amount)}`);
  };

  const handleUpdateTransaction = async (txn, { note, category, entityId }) => {
    soundFx.playKeypadClick();
    let updatedLedger = null;
    setLedgers((prev) => {
      const curr = prev[activeProfileId];
      if (!curr) return prev;
      const nextTxns = curr.transactions.map((t) =>
        t.txnId === txn.txnId
          ? {
              ...t,
              ledgerCategory: t.ledgerCategory || t.category,
              ...(typeof note === 'string' ? { note } : {}),
              ...(category ? { category } : {}),
              ...(entityId ? { entityId, entityType: entityId } : {}),
              ambiguous: false,
              categoryDecision: {
                ...(t.categoryDecision || {}),
                finalCategory: category || t.category,
                stage: 'user_correction',
                reasonCode: 'learned_from_correction',
                reasonDetail: 'learned from your correction',
                needsUserInput: false
              }
            }
          : t
      );
      updatedLedger = { ...curr, transactions: nextTxns };
      return { ...prev, [activeProfileId]: updatedLedger };
    });

    try {
      const patched = await finosApi.updateTransaction(activeProfileId, txn.txnId, {
        note,
        category,
        entityId
      });
      if (patched?.transaction?.categoryDecision) {
        setLedgers((prev) => {
          const curr = prev[activeProfileId];
          if (!curr) return prev;
          return {
            ...prev,
            [activeProfileId]: {
              ...curr,
              transactions: curr.transactions.map((t) =>
                t.txnId === txn.txnId
                  ? { ...t, categoryDecision: patched.transaction.categoryDecision }
                  : t
              )
            }
          };
        });
      }
    } catch (_err) {
      // Local fallback applies
    }

    if (updatedLedger) {
      pushDemoSnapshot(activeProfileId, updatedLedger);
      setForecastRefreshKey((k) => k + 1);
    }
    showToast(`Updated ${category || txn.category}`);
  };

  const handleTransitionStatus = async (txn, nextStatus) => {
    soundFx.playKeypadClick();
    const amountPaise = typeof txn.amountPaise === 'number' ? txn.amountPaise : toPaise(txn.amount);
    if (nextStatus === 'successful' && txn.type === 'debit' && amountPaise > activeLedger.balancePaise) {
      soundFx.playErrorBeep();
      showToast('Insufficient demo balance to settle pending payment.');
      return;
    }

    let updatedLedger = null;
    const ts = new Date().toISOString();
    setLedgers((prev) => {
      const curr = prev[activeProfileId];
      if (!curr) return prev;
      const target = curr.transactions.find((t) => t.txnId === txn.txnId);
      if (!target || target.status !== 'pending') return prev;

      let nextBal = curr.balancePaise;
      let applied = Boolean(target.balanceApplied);
      if (nextStatus === 'successful' && !applied) {
        if (target.type === 'debit') {
          if (amountPaise > nextBal) return prev;
          nextBal = subtractPaise(nextBal, amountPaise);
        } else if (target.type === 'credit') {
          nextBal = addPaise(nextBal, amountPaise);
        }
        applied = true;
      }

      const nextTxns = curr.transactions.map((t) =>
        t.txnId === txn.txnId
          ? {
              ...t,
              status: nextStatus,
              balanceApplied: applied,
              statusHistory: [
                ...(t.statusHistory || []),
                { status: nextStatus, timestamp: ts, reason: `Resolved to ${nextStatus}` }
              ]
            }
          : t
      );

      updatedLedger = { ...curr, balancePaise: nextBal, transactions: nextTxns };
      return { ...prev, [activeProfileId]: updatedLedger };
    });

    try {
      await finosApi.transitionTransactionStatus(activeProfileId, txn.txnId, {
        status: nextStatus,
        reason: `Demo resolved via Activity view`
      });
    } catch (_err) {
      // Local fallback still applies
    }

    if (updatedLedger) {
      pushDemoSnapshot(activeProfileId, updatedLedger);
      setForecastRefreshKey((k) => k + 1);
    }
    if (nextStatus === 'successful') soundFx.playSuccessChime();
    showToast(`Transaction marked ${nextStatus}`);
  };

  const handleRefundTransaction = async (txn) => {
    if (txn.refundedByTxnId || txn.status !== 'successful' || txn.type !== 'debit') {
      showToast('This transaction cannot be refunded again.');
      return;
    }

    soundFx.playSuccessChime();
    const ts = new Date().toISOString();
    const refundTxnId = `TXN-MOCK-REF-${Date.now().toString().slice(-6)}`;
    const refundPaise = typeof txn.amountPaise === 'number' ? txn.amountPaise : toPaise(txn.amount);
    const refundCredit = normalizeClientTransaction(
      {
        txnId: refundTxnId,
        utr: generateDemoUtr(),
        amountPaise: refundPaise,
        amount: fromPaise(refundPaise),
        type: 'credit',
        status: 'successful',
        paymentSource: txn.paymentSource || 'finos',
        bankAccountId: txn.bankAccountId,
        bankAccountLabel: txn.bankAccountLabel,
        category: txn.category,
        subcategory: 'Refund',
        entityId: txn.entityId || 'personal',
        originalTxnId: txn.txnId,
        merchant: {
          ...txn.merchant,
          name: `${txn.merchant?.name || 'Merchant'} (Refund)`
        },
        timestamp: ts,
        note: `Refund for ${txn.txnId}`
      },
      activeProfileId
    );

    let updatedLedger = null;
    setLedgers((prev) => {
      const curr = prev[activeProfileId];
      if (!curr) return prev;
      const orig = curr.transactions.find((t) => t.txnId === txn.txnId);
      if (!orig || orig.refundedByTxnId || orig.status !== 'successful') return prev;

      const nextTxns = [
        refundCredit,
        ...curr.transactions.map((t) =>
          t.txnId === txn.txnId
            ? {
                ...t,
                status: 'refunded',
                refundedByTxnId: refundTxnId,
                statusHistory: [
                  ...(t.statusHistory || []),
                  { status: 'refunded', timestamp: ts, reason: `Refunded by ${refundTxnId}` }
                ]
              }
            : t
        )
      ];

      updatedLedger = {
        ...curr,
        balancePaise: addPaise(curr.balancePaise, refundPaise),
        transactions: nextTxns
      };
      return { ...prev, [activeProfileId]: updatedLedger };
    });

    try {
      await finosApi.refundTransaction(activeProfileId, txn.txnId, {
        mode: 'refund',
        reason: 'Demo simulated refund'
      });
    } catch (_err) {
      // Local fallback still applies
    }

    if (updatedLedger) {
      pushDemoSnapshot(activeProfileId, updatedLedger);
      setForecastRefreshKey((k) => k + 1);
    }
    showToast(`Refunded ₹${formatINR(fromPaise(refundPaise))} once`);
  };

  const handleSimulatePendingTxn = async () => {
    soundFx.playKeypadClick();
    const bank = (BANK_ACCOUNTS_BY_PROFILE[activeProfileId] || [])[0];
    const pendingTxn = normalizeClientTransaction(
      {
        txnId: generateDemoTxnId(),
        utr: generateDemoUtr(),
        amountPaise: toPaise(199),
        amount: 199,
        type: 'debit',
        status: 'pending',
        paymentSource: 'phonepe',
        bankAccountId: bank?.bankAccountId,
        bankAccountLabel: bank?.label,
        category: 'Subscription',
        merchant: {
          id: 'pending_demo',
          name: 'StreamPlus Pending Demo',
          upiId: 'streamplus@mock',
          initial: 'S'
        },
        timestamp: new Date().toISOString(),
        note: 'Pending payment (does not deduct until settled)',
        balanceApplied: false
      },
      activeProfileId
    );

    let updatedLedger = null;
    setLedgers((prev) => {
      const curr = prev[activeProfileId];
      updatedLedger = {
        ...curr,
        transactions: [pendingTxn, ...curr.transactions]
      };
      return { ...prev, [activeProfileId]: updatedLedger };
    });

    if (updatedLedger) {
      pushDemoSnapshot(activeProfileId, updatedLedger);
    }
    showToast('Added pending ₹199 transaction (balance unchanged)');
  };

  const handleResetActivePersona = () => {
    const defaults = buildInitialLedgerForProfile(activeProfileId);
    setLedgers((prev) => ({
      ...prev,
      [activeProfileId]: defaults
    }));
    pushDemoSnapshot(activeProfileId, defaults);
    setForecastRefreshKey((k) => k + 1);
    showToast(`Reset ${personaConfig.label} demo funds & modules`);
  };

  const handleClearActiveHistory = () => {
    setLedgers((prev) => ({
      ...prev,
      [activeProfileId]: {
        ...prev[activeProfileId],
        transactions: []
      }
    }));
  };

  const handleResetAllPersonas = async () => {
    const defaults = buildInitialLedgers();
    setLedgers(defaults);
    try {
      await finosApi.resetDemoBackend();
      refreshApprovals();
      refreshContext();
    } catch (_err) {
      // Offline reset still applies locally
    }
    setForecastRefreshKey((k) => k + 1);
    showToast('All FinOS profiles & demo scenarios reset');
  };

  const themeStyle = {
    '--persona-accent': personaConfig.theme.accent,
    '--persona-accent-soft': personaConfig.theme.accentSoft,
    '--persona-accent-border': personaConfig.theme.accentBorder,
    '--persona-hero': personaConfig.theme.heroGradient,
    '--persona-glow': personaConfig.theme.glow
  };

  const toggleThemeMode = () => {
    soundFx.playKeypadClick();
    setThemeMode((prev) => {
      const next = prev === 'light' ? 'dark' : 'light';
      if (typeof localStorage !== 'undefined') {
        localStorage.setItem(STORAGE_KEY_THEME, next);
      }
      return next;
    });
  };

  const handleCopyHeaderUpi = () => {
    soundFx.playKeypadClick();
    if (typeof navigator !== 'undefined' && navigator.clipboard) {
      navigator.clipboard.writeText(effectivePayerProfile.upiId || '');
    }
    setUpiCopied(true);
    setTimeout(() => setUpiCopied(false), 1800);
  };

  const hasPendingApprovals = approvals.some((a) => a.status === 'pending');

  const initialRupees =
    activeProfileId.startsWith('student') && STUDENT_DEMO_PROFILES[activeProfileId]
      ? STUDENT_DEMO_PROFILES[activeProfileId].initialBalance
      : personaConfig.profile.initialBalance;

  const effectivePayerProfile = {
    ...personaConfig.profile,
    name: backendProfile?.displayName || personaConfig.profile?.name || personaConfig.label,
    controlMode: backendProfile?.identity?.controlMode,
    ageGroup: backendProfile?.identity?.ageGroup,
    familyMembers: backendProfile?.familyMembers || []
  };

  const pinnedFeatures =
    dashboard?.pinnedFeatures || backendProfile?.intent?.pinnedFeatures || [];

  return (
    <div
      className={`finos-app-viewport ${isFlipped ? 'is-flipped' : ''}`}
      data-theme={themeMode}
      style={themeStyle}
    >
      {/* Main Mobile-First FinOS Viewport */}
      <main className="finos-main-stage">
        <div className="finos-device phone-frame-mode">
          <div className="phone-notch-bar">
            <span className="phone-time">09:41</span>
            <div className="phone-dynamic-island">
              <div className="island-camera"></div>
            </div>
            <div className="phone-status-icons">
              <span className="status-wifi">5G</span>
              <span className="status-battery">100%</span>
            </div>
          </div>

          <div className="finos-screen-body">
            {!onboardedUser ? (
              <OnboardingScreen
                onComplete={handleCompleteOnboarding}
                loading={onboardingLoading}
                authError={authError}
              />
            ) : (
              <>
                {paymentStep === 'idle' && workspaceScreen === 'personal' && (
                  <PersonalScreen
                    profileId={activeProfileId}
                    personaId={personaConfig.id}
                    balance={activeBalanceRupees}
                    transactions={activeLedger.transactions}
                    moduleState={activeLedger.moduleState}
                    onBack={() => setWorkspaceScreen(null)}
                    onOpenSavings={() => setWorkspaceScreen('savings')}
                    onOpenInvestments={() => setWorkspaceScreen('investments')}
                    onOpenTotalInsights={() => {
                      setWorkspaceScreen(null);
                      setNavTab('insights');
                    }}
                    onOpenTotalHistory={() => setIsHistoryOpen(true)}
                    onTriggerPayment={handleTriggerModulePayment}
                    onBoostGoal={handleBoostGoal}
                    onResolveApproval={handleResolveApproval}
                    onRequestApproval={handleRequestApproval}
                    onCollectInvoice={handleCollectInvoice}
                  />
                )}

                {paymentStep === 'idle' && workspaceScreen === 'savings' && (
                  <SavingsScreen
                    profileId={activeProfileId}
                    personaId={personaConfig.id}
                    balance={activeBalanceRupees}
                    transactions={activeLedger.transactions}
                    moduleState={activeLedger.moduleState}
                    onBack={() => setWorkspaceScreen('personal')}
                    onBoostGoal={handleBoostGoal}
                    onWithdrawGoal={handleWithdrawGoal}
                    onCreateGoal={handleCreateGoal}
                    onUpdateRoundUp={handleUpdateRoundUp}
                    onOpenInvestments={() => setWorkspaceScreen('investments')}
                    onOpenTotalInsights={() => {
                      setWorkspaceScreen(null);
                      setNavTab('insights');
                    }}
                    onOpenTotalHistory={() => setIsHistoryOpen(true)}
                  />
                )}

                {paymentStep === 'idle' && workspaceScreen === 'investments' && (
                  <InvestmentsScreen
                    profileId={activeProfileId}
                    personaId={personaConfig.id}
                    balance={activeBalanceRupees}
                    transactions={activeLedger.transactions}
                    moduleState={activeLedger.moduleState}
                    onBack={() => setWorkspaceScreen('personal')}
                    onTriggerPayment={handleTriggerModulePayment}
                    onRedeemInvestment={handleRedeemInvestment}
                    onCreateSipFund={handleCreateSipFund}
                    onToggleSipPause={handleToggleSipPause}
                    onOpenSavings={() => setWorkspaceScreen('savings')}
                    onOpenTotalInsights={() => {
                      setWorkspaceScreen(null);
                      setNavTab('insights');
                    }}
                    onOpenTotalHistory={() => setIsHistoryOpen(true)}
                  />
                )}

                {paymentStep === 'idle' && workspaceScreen === 'family' && (
                  <FamilyGraphScreen
                    profileId={activeProfileId}
                    isBelow18={onboardedUser.ageGroup === 'below_18'}
                    transactions={activeLedger.transactions}
                    balance={activeBalanceRupees}
                    onBack={() => setWorkspaceScreen(null)}
                    onTriggerPayment={handleTriggerModulePayment}
                    onOpenTotalInsights={() => {
                      setWorkspaceScreen(null);
                      setNavTab('insights');
                    }}
                    onOpenTotalHistory={() => setIsHistoryOpen(true)}
                    onToast={showToast}
                  />
                )}

                {paymentStep === 'idle' && workspaceScreen === 'business' && (
                  <BusinessGraphScreen
                    profileId={activeProfileId}
                    transactions={activeLedger.transactions}
                    balance={activeBalanceRupees}
                    onBack={() => setWorkspaceScreen(null)}
                    onTriggerPayment={handleTriggerModulePayment}
                    onSimulateIncoming={handleSimulateIncoming}
                    onOpenTotalInsights={() => {
                      setWorkspaceScreen(null);
                      setNavTab('insights');
                    }}
                    onOpenTotalHistory={() => setIsHistoryOpen(true)}
                    onToast={showToast}
                  />
                )}

                {paymentStep === 'idle' && !workspaceScreen && (
                  <>
                    <div className={`finos-app-header ${navTab !== 'home' ? 'subpage-header' : ''}`}>
                      <div className="finos-mode-title-group">
                        {navTab === 'insights' ? (
                          <button
                            type="button"
                            className="finos-icon-circle-btn"
                            onClick={() => setNavTab('home')}
                            title="Back to Home"
                            aria-label="Back to Home"
                          >
                            <ArrowLeft size={15} />
                          </button>
                        ) : (
                          <button
                            type="button"
                            className="finos-header-avatar-btn"
                            onClick={() => setIsReceiveOpen(true)}
                            title="Your Receive QR"
                          >
                            {(effectivePayerProfile.name || 'F').slice(0, 1).toUpperCase()}
                            <span className="finos-header-qr-mini">
                              <QrCode size={9} />
                            </span>
                          </button>
                        )}
                        <div style={{ minWidth: 0 }}>
                          <h1 className="finos-mode-title">
                            {navTab === 'profile'
                              ? 'Profile & Controls'
                              : navTab === 'insights'
                                ? 'Total Insights'
                                : 'FinOS'}
                          </h1>
                          <button
                            type="button"
                            className="finos-upi-pill-btn"
                            onClick={handleCopyHeaderUpi}
                            title="Copy Demo UPI ID"
                          >
                            <span>{effectivePayerProfile.upiId}</span>
                            {upiCopied ? <Check size={11} /> : <Copy size={11} />}
                          </button>
                        </div>
                      </div>
                      <div className="finos-app-header-icons">
                        <button
                          type="button"
                          className="finos-icon-circle-btn"
                          onClick={toggleThemeMode}
                          title={themeMode === 'light' ? 'Switch to Dark Mode' : 'Switch to Light Mode'}
                          aria-label="Toggle color theme"
                        >
                          {themeMode === 'light' ? <Moon size={14} /> : <Sun size={14} />}
                        </button>
                        <button
                          type="button"
                          className={`finos-icon-circle-btn ${isFlipped ? 'active' : ''}`}
                          onClick={toggleFlip}
                          aria-pressed={isFlipped}
                          title={isFlipped ? 'Restore Normal Orientation' : 'Flip 180° for Charging Stand'}
                        >
                          <RotateCw size={14} />
                        </button>
                        <button
                          type="button"
                          className="finos-icon-circle-btn"
                          onClick={toggleMute}
                          title={isMuted ? 'Unmute Sounds' : 'Mute Sounds'}
                        >
                          {isMuted ? <VolumeX size={14} /> : <Volume2 size={14} />}
                        </button>
                        <button
                          type="button"
                          className={`finos-icon-circle-btn ${navTab === 'profile' ? 'active' : ''}`}
                          onClick={() => {
                            setWorkspaceScreen(null);
                            setNavTab('profile');
                          }}
                          title="Settings & Profile"
                        >
                          <Settings size={14} />
                        </button>
                        <button
                          type="button"
                          className="finos-icon-circle-btn"
                          onClick={() => setIsSecurityOpen(true)}
                          title="Security & App Controls"
                        >
                          <Bell size={14} />
                          {hasPendingApprovals && <span className="finos-unread-dot" />}
                        </button>
                      </div>
                    </div>

                    {navTab === 'profile' ? (
                      <ProfilePage
                        profileId={activeProfileId}
                        routeSlug={routeSlug}
                        personaConfig={personaConfig}
                        backendProfile={backendProfile}
                        pinnedFeatures={pinnedFeatures}
                        enabledSpaces={enabledSpaces}
                        onCreateGoal={handleCreateGoal}
                        onToggleSpace={handleToggleSpace}
                        onSaveSettings={handleSaveProfileSettings}
                        onTogglePinFeature={handleTogglePinAndSync}
                        onOpenInfraConsole={() => setIsInfraOpen(true)}
                        onLogout={!namedRoutePersona ? handleLogout : null}
                        authUser={authUser}
                        onToast={showToast}
                      />
                    ) : (
                      <PersonaDashboard
                        personaConfig={personaConfig}
                        activeProfileId={activeProfileId}
                        onSelectStudentProfile={handleSelectStudentProfile}
                        dashboard={dashboard}
                        contextSource={contextSource}
                        contextLoading={contextLoading}
                        balance={activeBalanceRupees}
                        transactions={activeLedger.transactions}
                        activeTab={navTab}
                        moduleState={activeLedger.moduleState}
                        highlightedModuleId={highlightedModuleId}
                        approvals={approvals}
                        forecastRefreshKey={forecastRefreshKey}
                        enabledSpaces={enabledSpaces}
                        onQuickAction={handleQuickAction}
                        onStartScan={handleStartScan}
                        onSelectMerchant={handleSelectMerchant}
                        onOpenReceive={() => setIsReceiveOpen(true)}
                        onOpenInsights={() => setNavTab('insights')}
                        onOpenSpace={(space) => setWorkspaceScreen(space)}
                        onTriggerPayment={handleTriggerModulePayment}
                        onBoostGoal={handleBoostGoal}
                        onResolveApproval={handleResolveApproval}
                        onRequestApproval={handleRequestApproval}
                        onCollectInvoice={handleCollectInvoice}
                        onOpenActivity={() => setIsHistoryOpen(true)}
                        onOpenInspector={() => setIsInspectorOpen(true)}
                        onOpenAssistant={() => setIsAssistantOpen(true)}
                        onTogglePin={handleTogglePinAndSync}
                      />
                    )}
                  </>
                )}

                {paymentStep === 'scan' && (
                  <QRScanner
                    merchants={personaConfig.merchants}
                    personaLabel={personaConfig.label}
                    onBack={handleBackToHome}
                    onSelectMerchant={handleSelectMerchant}
                    onQuickDemo={handleQuickDemo}
                  />
                )}

                {paymentStep === 'amount' && selectedMerchant && (
                  <AmountPage
                    merchant={selectedMerchant}
                    userBalance={activeBalanceRupees}
                    payerProfile={effectivePayerProfile}
                    activeProfileId={activeProfileId}
                    approvals={approvals}
                    onRequestPaymentApproval={handleRequestPaymentApproval}
                    onLaunchRealUpiIntent={handleLaunchRealUpiIntent}
                    onResolveRealUpi={handleResolveRealUpi}
                    onBack={() => setPaymentStep('scan')}
                    onProceed={handleAmountProceed}
                  />
                )}

                {paymentStep === 'pin' && selectedMerchant && (
                  <PinPage
                    paymentData={{
                      merchant: selectedMerchant,
                      amount: paymentData.amount
                    }}
                    payerProfile={effectivePayerProfile}
                    onBack={() => setPaymentStep('amount')}
                    onSuccess={handlePinSuccess}
                  />
                )}

                {paymentStep === 'processing' && selectedMerchant && (
                  <ProcessingPage
                    paymentData={{
                      merchant: selectedMerchant,
                      amount: paymentData.amount
                    }}
                    onComplete={handleProcessingComplete}
                  />
                )}

                {paymentStep === 'success' && lastTransaction && (
                  <PaymentSuccess
                    transaction={lastTransaction}
                    payerProfile={effectivePayerProfile}
                    onCreateSplit={handleCreatePostPaymentSplit}
                    onDone={handleBackToHome}
                    onNewPayment={handleStartScan}
                    onOpenHistory={() => setIsHistoryOpen(true)}
                  />
                )}
              </>
            )}
          </div>

          {Boolean(onboardedUser) && paymentStep === 'idle' && (
            <nav className="finos-bottom-nav" aria-label="Primary app navigation">
              <button
                type="button"
                className={`finos-nav-tab ${!workspaceScreen && navTab === 'home' ? 'active' : ''}`}
                onClick={() => {
                  setWorkspaceScreen(null);
                  setNavTab('home');
                }}
              >
                <span className="finos-nav-icon-pill">
                  <Home size={18} />
                </span>
                <span>Home</span>
              </button>

              {enabledSpaces.personal && (
                <button
                  type="button"
                  className={`finos-nav-tab ${workspaceScreen === 'personal' || workspaceScreen === 'savings' ? 'active' : ''}`}
                  onClick={() => setWorkspaceScreen('personal')}
                >
                  <span className="finos-nav-icon-pill">
                    <Wallet size={18} />
                  </span>
                  <span>Personal</span>
                </button>
              )}

              <button
                type="button"
                className="finos-nav-qr-slot"
                onClick={handleStartScan}
                aria-label="Scan and Pay"
                title="Scan & Pay"
              >
                <span className="finos-nav-qr-circle">
                  <ScanLine size={20} />
                </span>
                <span>Scan QR</span>
              </button>

              {enabledSpaces.family && (
                <button
                  type="button"
                  className={`finos-nav-tab ${workspaceScreen === 'family' ? 'active' : ''}`}
                  onClick={() => setWorkspaceScreen('family')}
                >
                  <span className="finos-nav-icon-pill">
                    <Users size={18} />
                  </span>
                  <span>Family</span>
                </button>
              )}

              {enabledSpaces.business && (
                <button
                  type="button"
                  className={`finos-nav-tab ${workspaceScreen === 'business' ? 'active' : ''}`}
                  onClick={() => setWorkspaceScreen('business')}
                >
                  <span className="finos-nav-icon-pill">
                    <Briefcase size={18} />
                  </span>
                  <span>Business</span>
                </button>
              )}

              {enabledSpaces.investments && (
                <button
                  type="button"
                  className={`finos-nav-tab ${workspaceScreen === 'investments' ? 'active' : ''}`}
                  onClick={() => setWorkspaceScreen('investments')}
                >
                  <span className="finos-nav-icon-pill">
                    <TrendingUp size={18} />
                  </span>
                  <span>Invest</span>
                </button>
              )}

              <button
                type="button"
                className={`finos-nav-tab ${!workspaceScreen && navTab === 'insights' ? 'active' : ''}`}
                onClick={() => {
                  setWorkspaceScreen(null);
                  setNavTab('insights');
                }}
              >
                <span className="finos-nav-icon-pill">
                  <Sparkles size={18} />
                </span>
                <span>Insights</span>
              </button>

              <button
                type="button"
                className={`finos-nav-tab ${!workspaceScreen && navTab === 'profile' ? 'active' : ''}`}
                onClick={() => {
                  setWorkspaceScreen(null);
                  setNavTab('profile');
                }}
              >
                <span className="finos-nav-icon-pill">
                  <User size={18} />
                </span>
                <span>User</span>
              </button>
            </nav>
          )}

          <div className="phone-home-indicator-bar">
            <div className="home-bar-pill"></div>
          </div>
        </div>
      </main>

      <TransactionHistoryModal
        isOpen={isHistoryOpen}
        onClose={() => setIsHistoryOpen(false)}
        transactions={activeLedger.transactions}
        onClearHistory={handleClearActiveHistory}
        onResetBalance={handleResetActivePersona}
        onUpdateTransaction={handleUpdateTransaction}
        onTransitionStatus={handleTransitionStatus}
        onRefundTransaction={handleRefundTransaction}
        onSimulatePendingTxn={handleSimulatePendingTxn}
        currentBalance={activeBalanceRupees}
        profileId={activeProfileId}
        personaLabel={personaConfig.label}
        initialBalance={initialRupees}
      />

      <ReceiveMoneyModal
        isOpen={isReceiveOpen}
        onClose={() => setIsReceiveOpen(false)}
        personaConfig={personaConfig}
        onSimulateIncoming={handleSimulateIncoming}
      />

      <SecurityControlsModal
        isOpen={isSecurityOpen}
        onClose={() => setIsSecurityOpen(false)}
        personaConfig={personaConfig}
        isMuted={isMuted}
        onToggleMute={toggleMute}
        onResetPersona={handleResetActivePersona}
        onResetAllPersonas={handleResetAllPersonas}
      />

      <ContextDebugModal
        isOpen={isInspectorOpen}
        onClose={() => setIsInspectorOpen(false)}
        dashboard={dashboard}
        source={contextSource}
        personaConfig={personaConfig}
        onTogglePin={togglePinFeature}
        onRefresh={refreshContext}
      />

      <AssistantModal
        isOpen={isAssistantOpen}
        onClose={() => setIsAssistantOpen(false)}
        profileId={activeProfileId}
        personaConfig={personaConfig}
      />

      <InfrastructureConsoleModal
        isOpen={isInfraOpen}
        onClose={() => setIsInfraOpen(false)}
        profileId={activeProfileId}
      />

      {toastMsg && (
        <div className="finos-toast" role="status">
          <CheckCircle2 size={15} style={{ color: '#00b9f1' }} />
          <span>{toastMsg}</span>
        </div>
      )}
    </div>
  );
}
