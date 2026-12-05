// Transaction Categorization & Entity Separation Engine (Pure JS — Zero Express/LLM Imports)
// Stage 2 pipeline: Own-account check -> Payee/VPA rules -> Text+Amount model fallback -> Confidence threshold gate.

export const UNCATEGORIZED_CATEGORY = 'Uncategorized';
export const DEFAULT_CONFIDENCE_THRESHOLD = 0.65;

const OWN_ACCOUNT_PATTERNS = [
  /\b(own\s*account|self\s*transfer|my\s*account|internal\s*transfer)\b/i,
  /\b(savings\s*vault|goal\s*boost|round[\s-]*up\s*auto[\s-]*save|piggy)\b/i
];

const OWN_ACCOUNT_VPAS = [
  'roundup.vault@mockbank',
  'goals.vault@mock',
  'goals.vault@mockbank',
  'self.vault@mockbank',
  'ppfas.sip@mock',
  'wealthgrow@mock'
];

export const CATEGORY_RULES = [
  {
    ruleId: 'rule_savings_goal',
    category: 'Savings Goal',
    entityType: 'internal_transfer',
    keywords: ['savings vault', 'goal boost', 'piggy', 'goals.vault'],
    vpaPatterns: [/vault@/i, /savings\./i],
    confidence: 0.96
  },
  {
    ruleId: 'rule_food_keywords',
    category: 'Food',
    entityType: 'personal',
    keywords: ['cafeteria', 'canteen', 'catering', 'snack', 'pizza', 'lunch', 'coffee', 'roasters', 'bakery', 'food', 'mess'],
    vpaPatterns: [/cafe|canteen|snack|coffee|bakery|roaster/i],
    confidence: 0.9
  },
  {
    ruleId: 'rule_travel_keywords',
    category: 'Travel',
    entityType: 'personal',
    keywords: ['metro', 'fuel', 'cab', 'railway', 'transit', 'petrol', 'uber', 'ola', 'commute', 'pass'],
    vpaPatterns: [/metro|uber|ola|rail|fuel|transit/i],
    confidence: 0.91
  },
  {
    ruleId: 'rule_split_settlement',
    category: 'Bill Split Settlement',
    entityType: 'personal',
    keywords: ['split', 'hostel', 'share'],
    vpaPatterns: [/split|hostel/i],
    confidence: 0.86
  },
  {
    ruleId: 'rule_groceries_keywords',
    category: 'Groceries',
    entityType: 'personal',
    keywords: ['freshbasket', 'grocery', 'groceries', 'mart', 'supermarket', 'pantry'],
    vpaPatterns: [/grocery|freshbasket|supermarket/i],
    confidence: 0.9
  },
  {
    ruleId: 'rule_utility_keywords',
    category: 'Household Utility',
    entityType: 'personal',
    keywords: ['electricity', 'metropower', 'broadband', 'homefiber', 'water', 'utility'],
    vpaPatterns: [/power|fiber|utility|water/i],
    confidence: 0.92
  },
  {
    ruleId: 'rule_rent_keywords',
    category: 'Monthly Rent',
    entityType: 'personal',
    keywords: ['rent', 'landlord', 'residency'],
    vpaPatterns: [/rent|landlord/i],
    confidence: 0.94
  },
  {
    ruleId: 'rule_investment_keywords',
    category: 'Investment',
    entityType: 'internal_transfer',
    keywords: ['sip', 'nifty', 'mutual', 'liquidfund', 'wealthgrow'],
    vpaPatterns: [/\.sip@|wealth|mutual|liquidfund/i],
    confidence: 0.95
  },
  {
    ruleId: 'rule_emi_keywords',
    category: 'EMI Repayment',
    entityType: 'personal',
    keywords: ['emi', 'installment', 'techfinance', 'loan'],
    vpaPatterns: [/emi|loan|finance@/i],
    confidence: 0.93
  },
  {
    ruleId: 'rule_subscription_keywords',
    category: 'Subscription',
    entityType: 'personal',
    keywords: ['cloud', 'streamplus', 'fitness', 'subscription', 'ott'],
    vpaPatterns: [/stream|ott|sub@/i],
    confidence: 0.89
  },
  {
    ruleId: 'rule_inventory_keywords',
    category: 'Inventory',
    entityType: 'business',
    keywords: ['packcraft', 'wholesale', 'swiftline', 'logistics', 'freight', 'corrugated', 'raw stock', 'supplier', 'restock', 'metropack'],
    vpaPatterns: [/pack|wholesale|logistics|supplier|freight/i],
    confidence: 0.91
  },
  {
    ruleId: 'rule_sales_keywords',
    category: 'Sales',
    entityType: 'business',
    keywords: ['pos counter', 'retail sales', 'qr customer', 'invoice', 'client'],
    vpaPatterns: [/pos@|sales@|client/i],
    confidence: 0.92
  },
  {
    ruleId: 'rule_books_keywords',
    category: 'Books',
    entityType: 'personal',
    keywords: ['bookstore', 'comic', 'manga', 'manual', 'stationery', 'hobby', 'art supplies'],
    vpaPatterns: [/comic|book|hobby|stationery/i],
    confidence: 0.85
  }
];

const AMBIGUOUS_KEYWORDS = ['catering', 'electronics', 'supplies', 'techgadgets', 'cloud', 'transfer', 'amazon', 'store'];

// Compact domain priors for the pure-JS Text + Amount fallback model (used ONLY when deterministic rules miss)
const BASE_MODEL_SEEDS = [
  { category: 'Food', entityType: 'personal', amountPaise: 24000, text: 'zomato swiggy biryani dosa chai tea restaurant kitchen tiffin thali dine' },
  { category: 'Food', entityType: 'personal', amountPaise: 18000, text: 'juice parlour burger bowl idli samosa eatery icecream' },
  { category: 'Travel', entityType: 'personal', amountPaise: 35000, text: 'irctc indigo rapido auto rickshaw fastag toll bus ticket flight' },
  { category: 'Travel', entityType: 'personal', amountPaise: 95000, text: 'airlines makemytrip redbus bmtc petrolpump shellhp' },
  { category: 'Groceries', entityType: 'personal', amountPaise: 65000, text: 'bigbasket blinkit zepto instamart kirana dmart dairy vegetables fruits' },
  { category: 'Household Utility', entityType: 'personal', amountPaise: 145000, text: 'bescom tneb adani gas cylinder airtel jiofiber actfibernet recharge' },
  { category: 'Monthly Rent', entityType: 'personal', amountPaise: 1800000, text: 'housing flat owner pg hostel accommodation maintenance society' },
  { category: 'Subscription', entityType: 'personal', amountPaise: 49900, text: 'spotify netflix hotstar youtube prime apple icloud gym membership' },
  { category: 'EMI Repayment', entityType: 'personal', amountPaise: 750000, text: 'bajajfinserv cred slice hdfc card autopay emidebit' },
  { category: 'Books', entityType: 'personal', amountPaise: 45000, text: 'crossword sapna notebook pen exam textbook study notes' },
  { category: 'Inventory', entityType: 'business', amountPaise: 1200000, text: 'fabric rawmaterial carton vendor dispatch warehouse gstgoods' },
  { category: 'Sales', entityType: 'business', amountPaise: 850000, text: 'razorpaymerchant bharatpe settlement customerorder checkout' }
];

function amountBucket(amountPaise) {
  const amt = Math.max(0, Number(amountPaise) || 0);
  if (amt <= 10000) return 'amt:under_100';
  if (amt <= 50000) return 'amt:100_to_500';
  if (amt <= 200000) return 'amt:500_to_2000';
  if (amt <= 1000000) return 'amt:2000_to_10000';
  return 'amt:above_10000';
}

export function extractTextAmountFeatures({ merchant = {}, note = '', amountPaise = 0 }) {
  const name = String(merchant?.name || '').toLowerCase();
  const upiId = String(merchant?.upiId || '').toLowerCase();
  const noteStr = String(note || '').toLowerCase();

  const [vpaLocal = '', vpaDomain = ''] = upiId.split('@');
  const rawTokens = `${name} ${vpaLocal.replace(/[._-]+/g, ' ')} ${noteStr}`
    .split(/[^a-z0-9]+/)
    .filter((t) => t.length >= 2 && !['mock', 'mockbank', 'mockupi', 'upi', 'pay', 'the', 'and', 'for'].includes(t));

  const features = [];
  const seen = new Set();
  for (const tok of rawTokens) {
    const f = `tok:${tok}`;
    if (!seen.has(f)) {
      seen.add(f);
      features.push(f);
    }
  }
  if (vpaDomain) {
    features.push(`vpa:@${vpaDomain}`);
  }
  features.push(amountBucket(amountPaise));
  return features;
}

export function trainTextAmountModel(extraExamples = []) {
  const classDocs = new Map();
  const vocab = new Set();

  const addDoc = ({ category, entityType = 'personal', merchant = {}, note = '', amountPaise = 0, text = '', weight = 1 }) => {
    if (!category || category === UNCATEGORIZED_CATEGORY) return;
    if (!classDocs.has(category)) {
      classDocs.set(category, {
        category,
        entityType,
        docCount: 0,
        totalTokens: 0,
        tokenCounts: new Map()
      });
    }
    const entry = classDocs.get(category);
    entry.docCount += weight;
    entry.entityType = entityType || entry.entityType;
    const feats = text
      ? extractTextAmountFeatures({ merchant: { name: text }, note: '', amountPaise })
      : extractTextAmountFeatures({ merchant, note, amountPaise });

    for (const f of feats) {
      vocab.add(f);
      entry.tokenCounts.set(f, (entry.tokenCounts.get(f) || 0) + weight);
      entry.totalTokens += weight;
    }
  };

  for (const seed of BASE_MODEL_SEEDS) {
    addDoc({ ...seed, weight: 1 });
  }

  for (const ex of extraExamples) {
    addDoc({ ...ex, weight: ex.weight || 5 });
  }

  const totalDocs = [...classDocs.values()].reduce((s, d) => s + d.docCount, 0);
  return {
    classDocs,
    vocabSize: Math.max(1, vocab.size),
    totalDocs: Math.max(1, totalDocs)
  };
}

const DEFAULT_MODEL = trainTextAmountModel();

export function scoreTextAmountModel({ merchant = {}, note = '', amountPaise = 0, model = DEFAULT_MODEL }) {
  const feats = extractTextAmountFeatures({ merchant, note, amountPaise });
  const textFeatsOnly = feats.filter((f) => f.startsWith('tok:'));
  const alpha = 0.1;
  const denomOffset = model.vocabSize * alpha;

  const scores = [];
  for (const cls of model.classDocs.values()) {
    const prior = Math.log(cls.docCount / model.totalDocs);
    let logProb = prior;
    const featureLogLikelihoods = {};
    for (const f of feats) {
      const count = cls.tokenCounts.get(f) || 0;
      const lp = Math.log((count + alpha) / (cls.totalTokens + denomOffset));
      featureLogLikelihoods[f] = lp;
      logProb += lp;
    }
    scores.push({
      category: cls.category,
      entityType: cls.entityType,
      logProb,
      featureLogLikelihoods
    });
  }

  scores.sort((a, b) => b.logProb - a.logProb);
  const maxLog = scores[0]?.logProb ?? 0;
  const exps = scores.map((s) => Math.exp(Math.max(-40, s.logProb - maxLog)));
  const sumExp = exps.reduce((a, b) => a + b, 0) || 1;

  const best = scores[0];
  const second = scores[1] || best;
  const rawConf = exps[0] / sumExp;
  const bestCls = model.classDocs.get(best.category);
  // Require at least one recognized text token beyond generic VPA/amount bucket for high confidence
  const hasKnownTextSignal = textFeatsOnly.some((f) => (bestCls?.tokenCounts.get(f) || 0) > 0);
  const confidence = Number((hasKnownTextSignal ? rawConf : Math.min(0.45, rawConf)).toFixed(3));

  const topFeatures = feats
    .map((f) => ({
      feature: f,
      contribution: Number(
        ((best.featureLogLikelihoods[f] ?? 0) - (second.featureLogLikelihoods[f] ?? 0)).toFixed(3)
      )
    }))
    .sort((a, b) => Math.abs(b.contribution) - Math.abs(a.contribution))
    .slice(0, 2);

  return {
    predictedCategory: best.category,
    entityType: best.entityType,
    confidence,
    topFeatures
  };
}

function isOwnAccountTransfer({ merchant = {}, note = '', txnType = null, existingEntity = null, profile = null }) {
  if (txnType === 'internal_transfer' || existingEntity === 'internal_transfer') {
    return true;
  }
  const upiKey = String(merchant?.upiId || '').trim().toLowerCase();
  const nameKey = String(merchant?.name || '').trim().toLowerCase();
  const noteKey = String(note || '').trim().toLowerCase();
  const combined = `${nameKey} ${upiKey} ${noteKey}`;

  if (OWN_ACCOUNT_VPAS.includes(upiKey)) return true;
  if (profile?.identity?.upiId && upiKey && upiKey === String(profile.identity.upiId).toLowerCase()) {
    return true;
  }
  return OWN_ACCOUNT_PATTERNS.some((rx) => rx.test(combined));
}

export function categorizeTransaction({
  merchant = {},
  note = '',
  amountPaise = 0,
  existingCategory = null,
  profile = null,
  learnedRules = {},
  feedbackModel = null,
  txnType = null,
  existingEntity = null,
  confidenceThreshold = DEFAULT_CONFIDENCE_THRESHOLD
}) {
  const upiKey = String(merchant?.upiId || '').trim().toLowerCase();
  const nameKey = String(merchant?.name || '').trim().toLowerCase();
  const haystack = `${nameKey} ${upiKey} ${String(note || '').toLowerCase()} ${String(merchant?.category || '').toLowerCase()}`;
  const persona = profile?.identity?.persona || 'student';

  // Stage 2 Step 1: Own-account / internal transfer check
  if (isOwnAccountTransfer({ merchant, note, txnType, existingEntity, profile })) {
    const isInvestment = /\b(sip|mutual|liquidfund|wealthgrow)\b/i.test(haystack);
    const category = isInvestment
      ? 'Investment'
      : existingCategory && existingCategory !== 'General' && existingCategory !== 'UPI Transfer'
        ? existingCategory
        : 'Savings Goal';
    return {
      category,
      predictedCategory: category,
      entityType: 'internal_transfer',
      confidence: 0.98,
      ambiguous: false,
      needsUserInput: false,
      stage: 'own_account_transfer',
      source: 'own_account_transfer',
      reasonCode: 'rule_own_account_transfer',
      topFeatures: [],
      reason: `Own-account / internal transfer detected (rule_own_account_transfer -> ${category}).`
    };
  }

  // Stage 2 Step 2a: User-learned overrides from existing feedback path
  const learned = learnedRules[upiKey] || learnedRules[nameKey];
  if (learned) {
    return {
      category: learned.category,
      predictedCategory: learned.category,
      entityType: learned.entityType,
      confidence: 0.99,
      ambiguous: false,
      needsUserInput: false,
      stage: 'user_correction',
      source: 'user_correction',
      reasonCode: 'learned_from_correction',
      topFeatures: [],
      reason: 'learned from your correction'
    };
  }

  // Stage 2 Step 2b: Explicit business supplier/sales category rules take precedence over ambiguous substrings (e.g. "Metro Paper")
  const explicitCat = String(existingCategory || merchant?.category || '').trim();
  if (/supplier|inventory|raw stock|b2b|packaging/i.test(explicitCat)) {
    const category = explicitCat || 'Supplier Payment';
    return {
      category,
      predictedCategory: category,
      entityType: 'business',
      confidence: 0.94,
      ambiguous: false,
      needsUserInput: false,
      stage: 'deterministic_rule',
      source: 'explicit_business_category',
      reasonCode: 'rule_explicit_business_supplier',
      topFeatures: [],
      reason: `Matched explicit business rule (rule_explicit_business_supplier -> "${category}").`
    };
  }
  if (/sales|invoice|receivable/i.test(explicitCat)) {
    const category = explicitCat || 'Sales';
    return {
      category,
      predictedCategory: category,
      entityType: 'business',
      confidence: 0.94,
      ambiguous: false,
      needsUserInput: false,
      stage: 'deterministic_rule',
      source: 'explicit_business_category',
      reasonCode: 'rule_explicit_business_sales',
      topFeatures: [],
      reason: `Matched explicit business rule (rule_explicit_business_sales -> "${category}").`
    };
  }

  // Stage 2 Step 2c: Deterministic Payee & VPA Pattern Rules
  for (const rule of CATEGORY_RULES) {
    const matchedKeyword = rule.keywords.some((kw) => haystack.includes(kw));
    const matchedVpa = (rule.vpaPatterns || []).some((rx) => rx.test(upiKey));
    if (matchedKeyword || matchedVpa) {
      const isAmbiguous =
        rule.entityType !== 'internal_transfer' &&
        persona === 'business' &&
        AMBIGUOUS_KEYWORDS.some((kw) => haystack.includes(kw));

      const entityType =
        rule.entityType === 'internal_transfer'
          ? 'internal_transfer'
          : persona === 'business' && rule.entityType === 'business'
            ? 'business'
            : rule.entityType;

      const confidence = isAmbiguous ? 0.62 : rule.confidence;
      const belowThreshold = confidence < confidenceThreshold;

      return {
        category: belowThreshold ? UNCATEGORIZED_CATEGORY : rule.category,
        predictedCategory: rule.category,
        entityType,
        confidence,
        ambiguous: isAmbiguous || belowThreshold,
        needsUserInput: belowThreshold,
        stage: belowThreshold ? 'uncategorized' : 'deterministic_rule',
        source: belowThreshold ? 'uncategorized_ambiguous_rule' : 'deterministic_rule',
        reasonCode: rule.ruleId,
        topFeatures: [],
        reason: belowThreshold
          ? `Matched ${rule.ruleId} ("${rule.category}") with low confidence (${Math.round(confidence * 100)}%); please confirm category.`
          : `Matched rule ${rule.ruleId} for ${rule.category}.`
      };
    }
  }

  // Stage 2 Step 3: Text + Amount model fallback ONLY for what rules miss
  const model = feedbackModel || DEFAULT_MODEL;
  const scored = scoreTextAmountModel({ merchant, note, amountPaise, model });
  const fallbackEntity = persona === 'business' ? 'business' : scored.entityType || 'personal';
  const topFeatSummary = scored.topFeatures.map((f) => f.feature).join(', ');

  // Stage 2 Step 4: Confidence threshold gate -> "Uncategorized" & ask user
  if (scored.confidence < confidenceThreshold) {
    return {
      category: UNCATEGORIZED_CATEGORY,
      predictedCategory: scored.predictedCategory,
      entityType: fallbackEntity,
      confidence: scored.confidence,
      ambiguous: true,
      needsUserInput: true,
      stage: 'uncategorized',
      source: 'model_low_confidence',
      reasonCode: 'below_confidence_threshold',
      topFeatures: scored.topFeatures,
      reason: `Confidence ${Math.round(scored.confidence * 100)}% is below ${Math.round(confidenceThreshold * 100)}% (top signals: ${topFeatSummary || 'none'}) — please choose a category.`
    };
  }

  return {
    category: scored.predictedCategory,
    predictedCategory: scored.predictedCategory,
    entityType: fallbackEntity,
    confidence: scored.confidence,
    ambiguous: false,
    needsUserInput: false,
    stage: 'text_amount_model',
    source: 'text_amount_model',
    reasonCode: 'model_text_amount',
    topFeatures: scored.topFeatures,
    reason: `Model fallback (${Math.round(scored.confidence * 100)}%) via top features: ${topFeatSummary}.`
  };
}

export function buildCategoryDecisionRecord({
  profileId,
  txnId,
  prediction,
  supersedesDecisionId = null,
  now = new Date()
}) {
  const createdAt = (now instanceof Date ? now : new Date(now)).toISOString();
  const rnd = Math.random().toString(36).slice(2, 8);
  return {
    decisionId: `catdec_${Date.now()}_${rnd}`,
    profileId,
    txnId,
    predictedCategory: prediction.predictedCategory || prediction.category || UNCATEGORIZED_CATEGORY,
    finalCategory: prediction.category || UNCATEGORIZED_CATEGORY,
    entityType: prediction.entityType || 'personal',
    confidence: Number(prediction.confidence ?? 0),
    stage: prediction.stage || 'deterministic_rule',
    reasonCode: prediction.reasonCode || 'unknown',
    reasonDetail: prediction.reason || '',
    topFeatures: Array.isArray(prediction.topFeatures) ? prediction.topFeatures.slice(0, 2) : [],
    needsUserInput: Boolean(prediction.needsUserInput),
    supersedesDecisionId,
    createdAt
  };
}

export function resolveLatestDecisionsByTxn(decisions = []) {
  const byTxn = {};
  for (const dec of decisions) {
    if (!dec?.txnId) continue;
    const prev = byTxn[dec.txnId];
    if (!prev || String(dec.createdAt) >= String(prev.createdAt)) {
      byTxn[dec.txnId] = dec;
    }
  }
  return byTxn;
}

export function summarizeEntityExpenses(transactions = [], decisionsByTxn = {}) {
  const summary = {
    personalPaise: 0,
    businessPaise: 0,
    internalTransfersPaise: 0,
    incomePaise: 0,
    byCategoryPaise: {}
  };

  for (const txn of transactions) {
    const s = txn.status || 'successful';
    if (s !== 'successful' && s !== 'completed') continue;
    const dec = decisionsByTxn[txn.txnId];
    const cat = dec?.finalCategory || txn.category || 'General';
    const entity = dec?.entityType || txn.entityId || txn.entityType || 'personal';
    const paise = Number(txn.amountPaise || 0);

    if (txn.type === 'credit') {
      if (entity === 'internal_transfer' || cat === 'Savings Goal') {
        summary.internalTransfersPaise += paise;
      } else if (!txn.originalTxnId) {
        summary.incomePaise += paise;
      }
      continue;
    }

    if (
      txn.type === 'internal_transfer' ||
      entity === 'internal_transfer' ||
      cat === 'Savings Goal' ||
      cat === 'Investment'
    ) {
      summary.internalTransfersPaise += paise;
      continue;
    }

    if (entity === 'business') {
      summary.businessPaise += paise;
    } else {
      summary.personalPaise += paise;
    }

    summary.byCategoryPaise[cat] = (summary.byCategoryPaise[cat] || 0) + paise;
  }

  return summary;
}
