// Transaction Categorization & Entity Separation Engine (Pure JS — Zero Express/LLM Imports)

const CATEGORY_RULES = [
  {
    category: 'Savings Goal',
    entityType: 'internal_transfer',
    keywords: ['savings vault', 'goal boost', 'piggy', 'goals.vault'],
    confidence: 0.96
  },
  {
    category: 'Food',
    entityType: 'personal',
    keywords: ['cafeteria', 'canteen', 'catering', 'snack', 'pizza', 'lunch', 'coffee', 'roasters', 'bakery', 'food', 'mess'],
    confidence: 0.9
  },
  {
    category: 'Travel',
    entityType: 'personal',
    keywords: ['metro', 'fuel', 'cab', 'railway', 'transit', 'petrol', 'uber', 'ola', 'commute', 'pass'],
    confidence: 0.91
  },
  {
    category: 'Bill Split Settlement',
    entityType: 'personal',
    keywords: ['split', 'hostel', 'share'],
    confidence: 0.86
  },
  {
    category: 'Groceries',
    entityType: 'personal',
    keywords: ['freshbasket', 'grocery', 'groceries', 'mart', 'supermarket', 'pantry'],
    confidence: 0.9
  },
  {
    category: 'Household Utility',
    entityType: 'personal',
    keywords: ['electricity', 'metropower', 'broadband', 'homefiber', 'water', 'utility'],
    confidence: 0.92
  },
  {
    category: 'Monthly Rent',
    entityType: 'personal',
    keywords: ['rent', 'landlord', 'residency'],
    confidence: 0.94
  },
  {
    category: 'Investment',
    entityType: 'internal_transfer',
    keywords: ['sip', 'nifty', 'mutual', 'liquidfund', 'wealthgrow'],
    confidence: 0.95
  },
  {
    category: 'EMI Repayment',
    entityType: 'personal',
    keywords: ['emi', 'installment', 'techfinance', 'loan'],
    confidence: 0.93
  },
  {
    category: 'Subscription',
    entityType: 'personal',
    keywords: ['cloud', 'streamplus', 'fitness', 'subscription', 'ott'],
    confidence: 0.89
  },
  {
    category: 'Inventory',
    entityType: 'business',
    keywords: ['packcraft', 'wholesale', 'swiftline', 'logistics', 'freight', 'corrugated', 'raw stock', 'supplier', 'restock'],
    confidence: 0.91
  },
  {
    category: 'Sales',
    entityType: 'business',
    keywords: ['pos counter', 'retail sales', 'qr customer', 'invoice', 'client'],
    confidence: 0.92
  },
  {
    category: 'Books',
    entityType: 'personal',
    keywords: ['bookstore', 'comic', 'manga', 'manual', 'stationery', 'hobby', 'art supplies'],
    confidence: 0.85
  }
];

const AMBIGUOUS_KEYWORDS = ['catering', 'electronics', 'supplies', 'techgadgets', 'cloud', 'transfer', 'amazon', 'store'];

export function categorizeTransaction({
  merchant = {},
  note = '',
  amountPaise = 0,
  existingCategory = null,
  profile = null,
  learnedRules = {}
}) {
  const upiKey = String(merchant?.upiId || '').trim().toLowerCase();
  const nameKey = String(merchant?.name || '').trim().toLowerCase();
  const haystack = `${nameKey} ${upiKey} ${String(note || '').toLowerCase()} ${String(merchant?.category || '').toLowerCase()}`;
  const persona = profile?.identity?.persona || 'student';

  // 1. User-learned overrides take highest deterministic precedence
  const learned = learnedRules[upiKey] || learnedRules[nameKey];
  if (learned) {
    return {
      category: learned.category,
      entityType: learned.entityType,
      confidence: 0.99,
      ambiguous: false,
      source: 'user_correction',
      reason: `Applied your remembered preference (${learned.category} · ${learned.entityType}).`
    };
  }

  // 1b. Explicit business supplier/sales/investment category takes precedence over ambiguous merchant substrings (e.g. "Metro Paper")
  const explicitCat = String(existingCategory || merchant?.category || '').trim();
  if (/supplier|inventory|raw stock|b2b|packaging/i.test(explicitCat)) {
    return {
      category: explicitCat || 'Supplier Payment',
      entityType: 'business',
      confidence: 0.94,
      ambiguous: false,
      source: 'explicit_business_category',
      reason: `Preserved explicit business category "${explicitCat}".`
    };
  }
  if (/sales|invoice|receivable/i.test(explicitCat)) {
    return {
      category: explicitCat || 'Sales',
      entityType: 'business',
      confidence: 0.94,
      ambiguous: false,
      source: 'explicit_business_category',
      reason: `Preserved explicit business category "${explicitCat}".`
    };
  }

  // 2. Match deterministic keyword rules
  for (const rule of CATEGORY_RULES) {
    if (rule.keywords.some((kw) => haystack.includes(kw))) {
      // Check ambiguity: e.g., Business owner paying catering/cloud/electronics or large generic spend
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

      return {
        category: rule.category,
        entityType,
        confidence: isAmbiguous ? 0.62 : rule.confidence,
        ambiguous: isAmbiguous,
        source: 'deterministic_rule',
        reason: isAmbiguous
          ? `Matched "${rule.category}", but this merchant can be either personal or business — please confirm entity.`
          : `Matched merchant/note pattern for ${rule.category}.`
      };
    }
  }

  // 3. Fallback to explicit existing category or ambiguous generic bucket
  const fallbackCategory = existingCategory || merchant?.category || 'General';
  const defaultEntity = persona === 'business' ? 'business' : 'personal';
  const isLargeUnknown = amountPaise >= 150000; // >= ₹1,500 unknown merchant
  const ambiguous = isLargeUnknown || AMBIGUOUS_KEYWORDS.some((kw) => haystack.includes(kw)) || fallbackCategory === 'General';

  return {
    category: fallbackCategory,
    entityType: defaultEntity,
    confidence: ambiguous ? 0.52 : 0.72,
    ambiguous,
    source: 'fallback_inference',
    reason: ambiguous
      ? `Low confidence (${fallbackCategory}); confirm whether this transaction is Personal or Business.`
      : `Inferred ${fallbackCategory} from merchant metadata.`
  };
}

export function summarizeEntityExpenses(transactions = []) {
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
    const paise = Number(txn.amountPaise || 0);
    if (txn.type === 'credit') {
      if (txn.entityId === 'internal_transfer' || txn.entityType === 'internal_transfer' || txn.category === 'Savings Goal') {
        summary.internalTransfersPaise += paise;
      } else if (!txn.originalTxnId) {
        summary.incomePaise += paise;
      }
      continue;
    }

    if (
      txn.type === 'internal_transfer' ||
      txn.entityId === 'internal_transfer' ||
      txn.entityType === 'internal_transfer' ||
      txn.category === 'Savings Goal' ||
      txn.category === 'Investment'
    ) {
      summary.internalTransfersPaise += paise;
      continue;
    }

    if (txn.entityId === 'business' || txn.entityType === 'business') {
      summary.businessPaise += paise;
    } else {
      summary.personalPaise += paise;
    }

    const cat = txn.category || 'General';
    summary.byCategoryPaise[cat] = (summary.byCategoryPaise[cat] || 0) + paise;
  }

  return summary;
}
