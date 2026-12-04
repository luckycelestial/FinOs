// Centralized FinOS Persona Configuration Engine
// Declaratively drives theme, hero card, quick actions, contextual insights,
// adaptive dashboard modules, merchants, and simulated initial ledger data.

export const PERSONA_ORDER = [
  'teenager',
  'student',
  'professional',
  'parent',
  'business'
];

export const COMMON_SECURITY_CONTROLS = {
  demoPin: '1234',
  maxTxnLimit: 100000,
  environmentLabel: 'DEMO • NO REAL MONEY',
  controls: [
    {
      id: 'sim_pin',
      label: 'Demo UPI PIN',
      value: '1234 (Local Only)',
      icon: 'Lock'
    },
    {
      id: 'sim_limit',
      label: 'Per-Txn Demo Cap',
      value: '₹1,00,000',
      icon: 'ShieldCheck'
    },
    {
      id: 'sim_network',
      label: 'Settlement Switch',
      value: 'Local Mock Ledger',
      icon: 'Cpu'
    }
  ]
};

export const PERSONA_CONFIGS = {
  teenager: {
    id: 'teenager',
    label: 'Teenager',
    modeTitle: 'Teen mode',
    shortLabel: 'Teen',
    tagline: 'Allowance, savings & guided spending',
    badgeIcon: 'Sparkles',
    theme: {
      accent: '#ec4899',
      accentStrong: '#db2777',
      accentSoft: '#311223',
      accentBorder: '#581c3c',
      heroGradient: '#db2777',
      glow: '#3b0e24'
    },
    profile: {
      name: 'Aarav (Teen Demo)',
      upiId: 'aarav.teen@mockbank',
      bankName: 'FinOS Junior Mock Vault',
      accountNumberMasked: '•••• 1904',
      initialBalance: 1450
    },
    heroCard: {
      eyebrow: 'Hey Aarav, your weekly stash',
      balanceLabel: 'Allowance remaining',
      secondaryPill: 'Weekly cap: ₹1,000',
      statusBadge: 'Guided Mode'
    },
    quickActions: [
      {
        id: 'scan_pay',
        label: 'Scan & Pay',
        icon: 'ScanLine',
        actionType: 'scan'
      },
      {
        id: 'savings_goals',
        label: 'Savings goals',
        icon: 'PiggyBank',
        actionType: 'module',
        targetModuleId: 'savings_goals'
      },
      {
        id: 'spending_limits',
        label: 'Spending limit',
        icon: 'Gauge',
        actionType: 'module',
        targetModuleId: 'spending_limit'
      },
      {
        id: 'parent_approvals',
        label: 'Approvals',
        icon: 'ShieldCheck',
        actionType: 'module',
        targetModuleId: 'parental_approvals',
        badge: '1'
      }
    ],
    primaryInsight: {
      type: 'positive',
      message: '₹650 away from your Gaming Headset goal. Keep saving!'
    },
    insights: [
      {
        id: 'teen_goal',
        type: 'positive',
        title: 'Goal momentum',
        message: 'You saved 74% of your ₹2,500 Gaming Headset target this month.',
        metric: '74%'
      },
      {
        id: 'teen_limit',
        type: 'info',
        title: 'Weekly guardrail',
        message: '₹580 left in your ₹1,000 weekly spending limit. Purchases over ₹500 ask Parent.',
        metric: '₹580 left'
      }
    ],
    modules: [
      {
        id: 'spending_limit',
        type: 'spending_limit',
        title: 'Weekly Spending Limit',
        subtitle: 'Guardrail managed with Parent',
        icon: 'Gauge',
        data: {
          limit: 1000,
          baseSpent: 420,
          approvalThreshold: 500
        }
      },
      {
        id: 'savings_goals',
        type: 'savings_goals',
        title: 'Savings Goals',
        subtitle: 'Tap Boost to move allowance into goals',
        icon: 'PiggyBank',
        data: {
          goals: [
            { id: 'headset', title: 'Gaming Headset', saved: 1850, target: 2500, boostAmount: 100 },
            { id: 'sketchbook', title: 'Art & Sketch Kit', saved: 450, target: 600, boostAmount: 50 }
          ]
        }
      },
      {
        id: 'parental_approvals',
        type: 'parental_approvals',
        title: 'Parental Approvals',
        subtitle: 'Requests above ₹500 sync with Parent mode',
        icon: 'ShieldCheck',
        data: {
          requests: [
            {
              id: 'req_art',
              item: 'Art Supplies Bundle',
              merchant: 'Campus Hobby Store',
              amount: 650,
              status: 'pending',
              requestedAt: 'Today, 02:10 PM'
            },
            {
              id: 'req_pass',
              item: 'Weekend Coding Workshop',
              merchant: 'TechClub Mock',
              amount: 550,
              status: 'approved',
              requestedAt: 'Yesterday'
            }
          ]
        }
      }
    ],
    merchants: [
      {
        id: 'teen_snacks',
        name: 'Campus Snack Shack',
        upiId: 'snackshack@mock',
        category: 'Snacks & Beverages',
        verified: true,
        avatarBg: 'linear-gradient(135deg, #ec4899 0%, #db2777 100%)',
        badgeColor: '#ec4899',
        initial: 'S',
        defaultAmount: 120,
        note: 'After-school smoothie & snacks'
      },
      {
        id: 'teen_books',
        name: 'Manga & Comics Corner',
        upiId: 'comiccorner@mockupi',
        category: 'Books & Hobbies',
        verified: true,
        avatarBg: 'linear-gradient(135deg, #8b5cf6 0%, #7c3aed 100%)',
        badgeColor: '#8b5cf6',
        initial: 'M',
        defaultAmount: 299,
        note: 'Graphic novel issue #4'
      },
      {
        id: 'teen_games',
        name: 'Arcade Zone Mock',
        upiId: 'arcadezone@mock',
        category: 'Gaming & Entertainment',
        verified: true,
        avatarBg: 'linear-gradient(135deg, #f43f5e 0%, #e11d48 100%)',
        badgeColor: '#f43f5e',
        initial: 'A',
        defaultAmount: 200,
        note: 'Weekend game credits'
      }
    ],
    initialTransactions: [
      {
        txnId: 'TXN-MOCK-TEEN-884120',
        utr: '628910448210',
        amount: 180,
        type: 'debit',
        category: 'Snacks',
        merchant: {
          id: 'teen_snacks',
          name: 'Campus Snack Shack',
          upiId: 'snackshack@mock',
          avatarBg: 'linear-gradient(135deg, #ec4899 0%, #db2777 100%)',
          initial: 'S'
        },
        timestamp: 'Today, 04:05 PM',
        note: 'Cold coffee & sandwich',
        simulated: true
      },
      {
        txnId: 'TXN-MOCK-TEEN-742910',
        utr: '628910447119',
        amount: 240,
        type: 'debit',
        category: 'Books',
        merchant: {
          id: 'teen_books',
          name: 'Manga & Comics Corner',
          upiId: 'comiccorner@mockupi',
          avatarBg: 'linear-gradient(135deg, #8b5cf6 0%, #7c3aed 100%)',
          initial: 'M'
        },
        timestamp: 'Yesterday, 06:20 PM',
        note: 'Sketching markers',
        simulated: true
      },
      {
        txnId: 'TXN-MOCK-TEEN-610294',
        utr: '628910441203',
        amount: 1000,
        type: 'credit',
        category: 'Allowance',
        merchant: {
          id: 'parent_allowance',
          name: 'Weekly Allowance (Parent)',
          upiId: 'parent.meera@mockbank',
          avatarBg: 'linear-gradient(135deg, #06b6d4 0%, #0891b2 100%)',
          initial: 'P'
        },
        timestamp: 'Mon, 09:00 AM',
        note: 'Weekly allowance',
        simulated: true
      }
    ]
  },

  student: {
    id: 'student',
    label: 'College Student',
    modeTitle: 'Student mode',
    shortLabel: 'Student',
    tagline: 'Pocket money, food budget & bill splits',
    badgeIcon: 'GraduationCap',
    theme: {
      accent: '#6366f1',
      accentStrong: '#4f46e5',
      accentSoft: '#1b1d45',
      accentBorder: '#31357a',
      heroGradient: '#5b5ce6',
      glow: '#1e1f4d'
    },
    profile: {
      name: 'Rohan (Student Demo)',
      upiId: 'studentdemo@mockbank',
      bankName: 'State Mock Bank',
      accountNumberMasked: '•••• 4321',
      initialBalance: 2450
    },
    heroCard: {
      eyebrow: 'Hey, ready for college?',
      balanceLabel: 'Pocket money remaining',
      secondaryPill: 'Food left: ₹350',
      statusBadge: 'Campus Pack'
    },
    quickActions: [
      {
        id: 'scan_pay',
        label: 'Scan & Pay',
        icon: 'ScanLine',
        actionType: 'scan'
      },
      {
        id: 'split_bills',
        label: 'Split bills',
        icon: 'Users',
        actionType: 'module',
        targetModuleId: 'split_bills',
        badge: '2'
      },
      {
        id: 'food_budget',
        label: 'Food budget',
        icon: 'Utensils',
        actionType: 'module',
        targetModuleId: 'food_budget'
      },
      {
        id: 'travel_pocket',
        label: 'Travel & Pass',
        icon: 'Train',
        actionType: 'module',
        targetModuleId: 'travel_pass'
      }
    ],
    primaryInsight: {
      type: 'warning',
      message: '₹350 left in your food budget.'
    },
    insights: [
      {
        id: 'stu_food',
        type: 'warning',
        title: 'Food budget pacing',
        message: '₹350 left out of ₹2,000 monthly food budget with 6 days remaining.',
        metric: '82% used'
      },
      {
        id: 'stu_split',
        type: 'info',
        title: 'Pending friend splits',
        message: '2 hostel group bills totaling ₹430 are ready for one-tap settlement.',
        metric: '₹430 due'
      }
    ],
    modules: [
      {
        id: 'split_bills',
        type: 'split_bills',
        title: 'Split Bills with Friends',
        subtitle: 'Settle your share via Mock UPI',
        icon: 'Users',
        data: {
          splits: [
            {
              id: 'split_pizza',
              title: 'Hostel Pizza Night',
              withWhom: 'Split with Kabir, Dev & Ananya',
              totalBill: 1120,
              yourShare: 280,
              upiId: 'kabir.hostel@mock',
              settled: false
            },
            {
              id: 'split_cab',
              title: 'Cab to Railway Station',
              withWhom: 'Split with Sneha',
              totalBill: 300,
              yourShare: 150,
              upiId: 'sneha.campus@mock',
              settled: false
            }
          ]
        }
      },
      {
        id: 'food_budget',
        type: 'budget_tracker',
        title: 'Food & Canteen Budget',
        subtitle: 'Tracks cafeteria & meal spends',
        icon: 'Utensils',
        data: {
          budget: 2000,
          baseSpent: 1650,
          categories: ['Cafeteria', 'Food', 'Canteen']
        }
      },
      {
        id: 'travel_pass',
        type: 'travel_pass',
        title: 'Campus Travel & Pocket Money',
        subtitle: 'Metro card & daily commute allocation',
        icon: 'Train',
        data: {
          metroBalance: 240,
          monthlyTravelCap: 800,
          travelSpent: 510,
          pocketMoneyGoal: 'Save ₹500 before semester finals'
        }
      }
    ],
    merchants: [
      {
        id: 'cafeteria',
        name: 'Campus Cafeteria Mock',
        upiId: 'cafeteria@mockupi',
        category: 'Food & Canteen',
        verified: true,
        avatarBg: 'linear-gradient(135deg, #f59e0b 0%, #d97706 100%)',
        badgeColor: '#f59e0b',
        initial: 'C',
        defaultAmount: 180,
        note: 'Lunch and beverages'
      },
      {
        id: 'bookstore',
        name: 'College Bookstore Demo',
        upiId: 'bookstore@mockupi',
        category: 'Academic Books & Supplies',
        verified: true,
        avatarBg: 'linear-gradient(135deg, #6366f1 0%, #4f46e5 100%)',
        badgeColor: '#6366f1',
        initial: 'B',
        defaultAmount: 450,
        note: 'Semester lab manual'
      },
      {
        id: 'catering',
        name: 'Catering Events Demo',
        upiId: 'cateringdemo@mock',
        category: 'Food & Catering Services',
        verified: true,
        avatarBg: 'linear-gradient(135deg, #10b981 0%, #059669 100%)',
        badgeColor: '#10b981',
        initial: 'C',
        defaultAmount: 350,
        note: 'Club event catering share'
      },
      {
        id: 'techfest',
        name: 'Annual TechFest 2026 Demo',
        upiId: 'techfest2026@mockupi',
        category: 'Hackathon Registration',
        verified: true,
        avatarBg: 'linear-gradient(135deg, #8b5cf6 0%, #7c3aed 100%)',
        badgeColor: '#8b5cf6',
        initial: 'T',
        defaultAmount: 300,
        note: 'Team hackathon entry fee'
      }
    ],
    initialTransactions: [
      {
        txnId: 'TXN-MOCK-910283748291',
        utr: '628994827104',
        amount: 250,
        type: 'debit',
        category: 'Food',
        merchant: {
          id: 'cafeteria',
          name: 'Campus Cafeteria Mock',
          upiId: 'cafeteria@mockupi',
          avatarBg: 'linear-gradient(135deg, #f59e0b 0%, #d97706 100%)',
          initial: 'C'
        },
        timestamp: 'Today, 01:15 PM',
        note: 'Mock canteen lunch',
        simulated: true
      },
      {
        txnId: 'TXN-MOCK-839201445102',
        utr: '628994810293',
        amount: 190,
        type: 'debit',
        category: 'Travel',
        merchant: {
          id: 'metro',
          name: 'City Metro Smart Pass',
          upiId: 'metrotransit@mock',
          avatarBg: 'linear-gradient(135deg, #6366f1 0%, #4f46e5 100%)',
          initial: 'M'
        },
        timestamp: 'Yesterday, 09:40 AM',
        note: 'Metro recharge',
        simulated: true
      },
      {
        txnId: 'TXN-MOCK-701928374651',
        utr: '628994801122',
        amount: 3000,
        type: 'credit',
        category: 'Pocket Money',
        merchant: {
          id: 'pocket_credit',
          name: 'Monthly Pocket Money',
          upiId: 'familyvault@mockbank',
          avatarBg: 'linear-gradient(135deg, #10b981 0%, #059669 100%)',
          initial: 'P'
        },
        timestamp: '01 Dec, 10:00 AM',
        note: 'December allowance',
        simulated: true
      }
    ]
  },

  professional: {
    id: 'professional',
    label: 'Working Pro',
    modeTitle: 'Professional mode',
    shortLabel: 'Pro',
    tagline: 'Salary, SIP investments, rent, EMIs & subs',
    badgeIcon: 'Briefcase',
    theme: {
      accent: '#10b981',
      accentStrong: '#059669',
      accentSoft: '#0b2b22',
      accentBorder: '#144d3c',
      heroGradient: '#059669',
      glow: '#0a2e22'
    },
    profile: {
      name: 'Vikram (Pro Demo)',
      upiId: 'vikram.pro@mockbank',
      bankName: 'Apex Corporate Mock Bank',
      accountNumberMasked: '•••• 8842',
      initialBalance: 42800
    },
    heroCard: {
      eyebrow: 'Your monthly overview',
      balanceLabel: 'Available balance',
      secondaryPill: 'Savings rate: 28%',
      statusBadge: 'Wealth Pro'
    },
    quickActions: [
      {
        id: 'scan_pay',
        label: 'Scan & Pay',
        icon: 'ScanLine',
        actionType: 'scan'
      },
      {
        id: 'rent_cards',
        label: 'Rent & Bills',
        icon: 'Home',
        actionType: 'module',
        targetModuleId: 'salary_cashflow'
      },
      {
        id: 'investments',
        label: 'Investments',
        icon: 'TrendingUp',
        actionType: 'module',
        targetModuleId: 'investments'
      },
      {
        id: 'upcoming_emis',
        label: 'Upcoming EMIs',
        icon: 'CalendarClock',
        actionType: 'module',
        targetModuleId: 'emis_subscriptions',
        badge: '3d'
      }
    ],
    primaryInsight: {
      type: 'warning',
      message: 'Your EMI is due in 3 days.'
    },
    insights: [
      {
        id: 'pro_emi',
        type: 'warning',
        title: 'Upcoming EMI alert',
        message: 'MacBook Pro No-Cost EMI of ₹8,450 is due in 3 days. Available balance covers it 5x.',
        metric: '₹8,450'
      },
      {
        id: 'pro_sip',
        type: 'positive',
        title: 'SIP portfolio growth',
        message: 'Automated investments are up +12.4% annualized across 2 funds.',
        metric: '+12.4%'
      }
    ],
    modules: [
      {
        id: 'salary_cashflow',
        type: 'salary_cashflow',
        title: 'Salary & Monthly Outflows',
        subtitle: 'Salary breakdown & one-tap rent',
        icon: 'Wallet',
        data: {
          monthlySalary: 115000,
          rentAmount: 24000,
          rentUpi: 'skyline.landlord@mock',
          allocations: [
            { label: 'Rent & Living', amount: 42200, color: '#3b82f6' },
            { label: 'Investments (SIP)', amount: 30000, color: '#10b981' },
            { label: 'Surplus Liquid', amount: 42800, color: '#f59e0b' }
          ]
        }
      },
      {
        id: 'investments',
        type: 'investments',
        title: 'Investments & SIPs',
        subtitle: 'Wealth portfolio tracker',
        icon: 'TrendingUp',
        data: {
          totalValue: 482500,
          gainPercent: '+12.4%',
          funds: [
            { id: 'nifty', name: 'Nifty 50 Index SIP', value: 312000, monthlySip: 18000, returnPct: '+14.1%', upiId: 'nifty50sip@mock' },
            { id: 'liquid', name: 'Emergency Liquid Fund', value: 170500, monthlySip: 12000, returnPct: '+7.2%', upiId: 'liquidfund@mock' }
          ]
        }
      },
      {
        id: 'emis_subscriptions',
        type: 'emis_subscriptions',
        title: 'EMIs & Subscriptions',
        subtitle: 'Manage recurring outflows & pay early',
        icon: 'CalendarClock',
        data: {
          emis: [
            { id: 'emi_laptop', title: 'MacBook Pro EMI (6/12)', amount: 8450, dueIn: 'Due in 3 days', upiId: 'techfinance@mock' }
          ],
          subscriptions: [
            { id: 'sub_cloud', name: 'Cloud Workspace Pro', amount: 649, cycle: 'Monthly', active: true },
            { id: 'sub_ott', name: 'StreamPlus 4K', amount: 499, cycle: 'Monthly', active: true },
            { id: 'sub_gym', name: 'Pulse Fitness Club', amount: 1800, cycle: 'Monthly', active: true }
          ]
        }
      }
    ],
    merchants: [
      {
        id: 'pro_rent',
        name: 'Skyline Residency Rent',
        upiId: 'skyline.landlord@mock',
        category: 'Monthly Rent',
        verified: true,
        avatarBg: 'linear-gradient(135deg, #10b981 0%, #059669 100%)',
        badgeColor: '#10b981',
        initial: 'S',
        defaultAmount: 24000,
        note: 'December apartment rent'
      },
      {
        id: 'pro_emi',
        name: 'TechFinance EMI Desk',
        upiId: 'techfinance@mock',
        category: 'EMI Repayment',
        verified: true,
        avatarBg: 'linear-gradient(135deg, #0ea5e9 0%, #0284c7 100%)',
        badgeColor: '#0ea5e9',
        initial: 'T',
        defaultAmount: 8450,
        note: 'Laptop EMI installment 6/12'
      },
      {
        id: 'pro_sip',
        name: 'WealthGrow Mutual SIP',
        upiId: 'nifty50sip@mock',
        category: 'SIP Investment',
        verified: true,
        avatarBg: 'linear-gradient(135deg, #22c55e 0%, #16a34a 100%)',
        badgeColor: '#22c55e',
        initial: 'W',
        defaultAmount: 5000,
        note: 'Additional Nifty 50 top-up'
      }
    ],
    initialTransactions: [
      {
        txnId: 'TXN-MOCK-PRO-512098',
        utr: '628981203941',
        amount: 18000,
        type: 'debit',
        category: 'Investment',
        merchant: {
          id: 'pro_sip',
          name: 'Nifty 50 Index SIP',
          upiId: 'nifty50sip@mock',
          avatarBg: 'linear-gradient(135deg, #10b981 0%, #059669 100%)',
          initial: 'N'
        },
        timestamp: 'Today, 09:30 AM',
        note: 'Auto-SIP December',
        simulated: true
      },
      {
        txnId: 'TXN-MOCK-PRO-498211',
        utr: '628981190022',
        amount: 649,
        type: 'debit',
        category: 'Subscription',
        merchant: {
          id: 'sub_cloud',
          name: 'Cloud Workspace Pro',
          upiId: 'cloudpro@mock',
          avatarBg: 'linear-gradient(135deg, #3b82f6 0%, #2563eb 100%)',
          initial: 'C'
        },
        timestamp: 'Yesterday, 11:12 AM',
        note: 'Monthly subscription',
        simulated: true
      },
      {
        txnId: 'TXN-MOCK-PRO-100293',
        utr: '628981000192',
        amount: 115000,
        type: 'credit',
        category: 'Salary',
        merchant: {
          id: 'salary_credit',
          name: 'TechNova Systems Salary',
          upiId: 'payroll.technova@mock',
          avatarBg: 'linear-gradient(135deg, #10b981 0%, #047857 100%)',
          initial: 'T'
        },
        timestamp: '01 Dec, 08:00 AM',
        note: 'November Salary Credit',
        simulated: true
      }
    ]
  },

  parent: {
    id: 'parent',
    label: 'Parent',
    modeTitle: 'Parent mode',
    shortLabel: 'Parent',
    tagline: 'Household bills, family budget & child approvals',
    badgeIcon: 'Users',
    theme: {
      accent: '#06b6d4',
      accentStrong: '#0891b2',
      accentSoft: '#0b2733',
      accentBorder: '#13475c',
      heroGradient: '#0891b2',
      glow: '#0a2936'
    },
    profile: {
      name: 'Meera (Parent Demo)',
      upiId: 'meera.family@mockbank',
      bankName: 'Family Trust Mock Bank',
      accountNumberMasked: '•••• 6710',
      initialBalance: 18500
    },
    heroCard: {
      eyebrow: 'Your family finances',
      balanceLabel: 'Household budget remaining',
      secondaryPill: 'Approvals: 2 pending',
      statusBadge: 'Family Hub'
    },
    quickActions: [
      {
        id: 'scan_pay',
        label: 'Scan & Pay',
        icon: 'ScanLine',
        actionType: 'scan'
      },
      {
        id: 'household_bills',
        label: 'Household bills',
        icon: 'Receipt',
        actionType: 'module',
        targetModuleId: 'household_bills',
        badge: '2'
      },
      {
        id: 'allowances',
        label: 'Allowances',
        icon: 'Wallet',
        actionType: 'module',
        targetModuleId: 'family_budget'
      },
      {
        id: 'approvals',
        label: 'Approvals',
        icon: 'ShieldCheck',
        actionType: 'module',
        targetModuleId: 'child_approvals',
        badge: '2'
      }
    ],
    primaryInsight: {
      type: 'warning',
      message: "Your child's purchase needs approval."
    },
    insights: [
      {
        id: 'par_approval',
        type: 'warning',
        title: 'Child approval queue',
        message: "Aarav requested ₹650 for Art Supplies Bundle. Review & approve or decline.",
        metric: '2 pending'
      },
      {
        id: 'par_bills',
        type: 'info',
        title: 'Utility bills ready',
        message: 'Electricity (₹2,450) & Fiber Broadband (₹999) are due this week.',
        metric: '₹3,449'
      }
    ],
    modules: [
      {
        id: 'child_approvals',
        type: 'child_approvals',
        title: 'Child Approvals Queue',
        subtitle: 'Approve or decline teen spending requests',
        icon: 'ShieldCheck',
        data: {
          requests: [
            {
              id: 'req_art',
              childName: 'Aarav (Teen)',
              item: 'Art Supplies Bundle',
              merchant: 'Campus Hobby Store',
              amount: 650,
              status: 'pending',
              requestedAt: '18 mins ago'
            },
            {
              id: 'req_books',
              childName: 'Riya (School)',
              item: 'School Book Fair Pass',
              merchant: 'Scholastic Mock Fair',
              amount: 400,
              status: 'pending',
              requestedAt: '2 hrs ago'
            }
          ]
        }
      },
      {
        id: 'household_bills',
        type: 'household_bills',
        title: 'Household Bills Due',
        subtitle: 'One-tap UPI utility payments',
        icon: 'Receipt',
        data: {
          bills: [
            { id: 'bill_elec', title: 'Metro Power Electricity', due: 'Due in 2 days', amount: 2450, upiId: 'metropower@mock' },
            { id: 'bill_wifi', title: 'Home Fiber Broadband', due: 'Due in 5 days', amount: 999, upiId: 'homefiber@mock' }
          ]
        }
      },
      {
        id: 'family_budget',
        type: 'family_budget',
        title: 'Family Budget & Child Allowances',
        subtitle: 'Monthly household allocation',
        icon: 'Users',
        data: {
          totalBudget: 35000,
          baseSpent: 16500,
          buckets: [
            { label: 'Groceries & Pantry', spent: 9200, limit: 15000 },
            { label: 'Utilities & Maintenance', spent: 4300, limit: 10000 },
            { label: 'Child Allowances (Aarav & Riya)', spent: 3000, limit: 4000, upiId: 'aarav.teen@mockbank', topupAmount: 500 }
          ]
        }
      }
    ],
    merchants: [
      {
        id: 'par_groceries',
        name: 'FreshBasket Family Mart',
        upiId: 'freshbasket@mock',
        category: 'Household Groceries',
        verified: true,
        avatarBg: 'linear-gradient(135deg, #06b6d4 0%, #0891b2 100%)',
        badgeColor: '#06b6d4',
        initial: 'F',
        defaultAmount: 1450,
        note: 'Weekly groceries & fruits'
      },
      {
        id: 'par_elec',
        name: 'Metro Power Electricity',
        upiId: 'metropower@mock',
        category: 'Utility Bill',
        verified: true,
        avatarBg: 'linear-gradient(135deg, #0ea5e9 0%, #0284c7 100%)',
        badgeColor: '#0ea5e9',
        initial: 'M',
        defaultAmount: 2450,
        note: 'Monthly electricity bill'
      },
      {
        id: 'par_allowance',
        name: 'Aarav Teen Allowance',
        upiId: 'aarav.teen@mockbank',
        category: 'Child Allowance',
        verified: true,
        avatarBg: 'linear-gradient(135deg, #ec4899 0%, #db2777 100%)',
        badgeColor: '#ec4899',
        initial: 'A',
        defaultAmount: 500,
        note: 'Bonus weekly allowance'
      }
    ],
    initialTransactions: [
      {
        txnId: 'TXN-MOCK-PAR-319822',
        utr: '628971029384',
        amount: 1680,
        type: 'debit',
        category: 'Groceries',
        merchant: {
          id: 'par_groceries',
          name: 'FreshBasket Family Mart',
          upiId: 'freshbasket@mock',
          avatarBg: 'linear-gradient(135deg, #06b6d4 0%, #0891b2 100%)',
          initial: 'F'
        },
        timestamp: 'Today, 10:45 AM',
        note: 'Household essentials',
        simulated: true
      },
      {
        txnId: 'TXN-MOCK-PAR-298401',
        utr: '628971018290',
        amount: 1000,
        type: 'debit',
        category: 'Allowance',
        merchant: {
          id: 'par_allowance',
          name: 'Aarav Teen Allowance',
          upiId: 'aarav.teen@mockbank',
          avatarBg: 'linear-gradient(135deg, #ec4899 0%, #db2777 100%)',
          initial: 'A'
        },
        timestamp: 'Mon, 09:00 AM',
        note: 'Weekly allowance transfer',
        simulated: true
      }
    ]
  },

  business: {
    id: 'business',
    label: 'Business Owner',
    modeTitle: 'Business mode',
    shortLabel: 'Business',
    tagline: 'Sales, invoices, inventory & cash-flow prediction',
    badgeIcon: 'Store',
    theme: {
      accent: '#f59e0b',
      accentStrong: '#d97706',
      accentSoft: '#2e1f09',
      accentBorder: '#573a10',
      heroGradient: '#d97706',
      glow: '#362308'
    },
    profile: {
      name: 'Kiran Studio & Retail',
      upiId: 'kiranretail.biz@mockbank',
      bankName: 'Merchant Current Mock Bank',
      accountNumberMasked: '•••• 9025',
      initialBalance: 86400
    },
    heroCard: {
      eyebrow: 'Your business today',
      balanceLabel: 'Available working capital',
      secondaryPill: "Today's sales: +₹14,200",
      statusBadge: 'Merchant OS'
    },
    quickActions: [
      {
        id: 'receive_money',
        label: 'Receive money',
        icon: 'QrCode',
        actionType: 'receive'
      },
      {
        id: 'scan_pay',
        label: 'Pay Supplier',
        icon: 'ScanLine',
        actionType: 'scan'
      },
      {
        id: 'invoices',
        label: 'Invoices',
        icon: 'FileText',
        actionType: 'module',
        targetModuleId: 'invoices_pending',
        badge: '2'
      },
      {
        id: 'cash_flow',
        label: 'Cash flow',
        icon: 'LineChart',
        actionType: 'module',
        targetModuleId: 'cash_flow_prediction'
      }
    ],
    primaryInsight: {
      type: 'warning',
      message: 'Potential cash shortage next week.'
    },
    insights: [
      {
        id: 'biz_shortage',
        type: 'warning',
        title: 'Cash-flow prediction',
        message: 'Supplier payout (₹32,000) & GST due next Thu may dip buffer unless ₹27,700 in invoices are collected.',
        metric: 'Next week'
      },
      {
        id: 'biz_sales',
        type: 'positive',
        title: 'Today’s UPI collections',
        message: '14 customer orders settled today totaling ₹14,200 (+18% vs avg).',
        metric: '+₹14,200'
      }
    ],
    modules: [
      {
        id: 'cash_flow_prediction',
        type: 'cash_flow_prediction',
        title: '14-Day Cash-Flow Prediction',
        subtitle: 'Sales inflows vs supplier & tax outflows',
        icon: 'LineChart',
        data: {
          todaySales: 14200,
          pendingReceivables: 27700,
          upcomingOutflows: 38500,
          forecastBars: [
            { day: 'Today', inflow: 14200, outflow: 4800 },
            { day: 'Fri', inflow: 11500, outflow: 6200 },
            { day: 'Sat', inflow: 16800, outflow: 5000 },
            { day: 'Mon', inflow: 9400, outflow: 18500 },
            { day: 'Thu', inflow: 8200, outflow: 24000, risk: true }
          ]
        }
      },
      {
        id: 'invoices_pending',
        type: 'invoices_pending',
        title: 'Invoices & Pending Payments',
        subtitle: 'Collect overdue client invoices',
        icon: 'FileText',
        data: {
          invoices: [
            { id: 'INV-204', client: 'Apex Retail Hub', amount: 18500, status: 'Overdue 2d', collected: false },
            { id: 'INV-209', client: 'Metro Roasters Cafe', amount: 9200, status: 'Due in 2d', collected: false }
          ]
        }
      },
      {
        id: 'inventory_expenses',
        type: 'inventory_expenses',
        title: 'Inventory & Supplier Expenses',
        subtitle: 'Pay stock restock invoices via Mock UPI',
        icon: 'Package',
        data: {
          expenses: [
            { id: 'exp_pkg', vendor: 'PackCraft Corrugated Co.', item: '500x Eco Mailer Boxes', amount: 6400, upiId: 'packcraft@mock' },
            { id: 'exp_log', vendor: 'SwiftLine Logistics', item: 'Regional Freight Batch', amount: 4200, upiId: 'swiftline@mock' }
          ]
        }
      }
    ],
    merchants: [
      {
        id: 'biz_pack',
        name: 'PackCraft Corrugated Co.',
        upiId: 'packcraft@mock',
        category: 'Inventory Packaging',
        verified: true,
        avatarBg: 'linear-gradient(135deg, #f59e0b 0%, #d97706 100%)',
        badgeColor: '#f59e0b',
        initial: 'P',
        defaultAmount: 6400,
        note: 'Inventory restock batch #42'
      },
      {
        id: 'biz_logistics',
        name: 'SwiftLine Logistics',
        upiId: 'swiftline@mock',
        category: 'Shipping & Freight',
        verified: true,
        avatarBg: 'linear-gradient(135deg, #fb923c 0%, #ea580c 100%)',
        badgeColor: '#fb923c',
        initial: 'S',
        defaultAmount: 4200,
        note: 'Weekly dispatch settlement'
      },
      {
        id: 'biz_wholesale',
        name: 'Metro Wholesale Traders',
        upiId: 'metrowholesale@mock',
        category: 'Raw Materials',
        verified: true,
        avatarBg: 'linear-gradient(135deg, #eab308 0%, #ca8a04 100%)',
        badgeColor: '#eab308',
        initial: 'M',
        defaultAmount: 12500,
        note: 'Raw stock procurement'
      }
    ],
    initialTransactions: [
      {
        txnId: 'TXN-MOCK-BIZ-901234',
        utr: '628955102938',
        amount: 14200,
        type: 'credit',
        category: 'Sales',
        merchant: {
          id: 'pos_batch',
          name: 'POS Counter UPI Batch',
          upiId: 'pos.settlement@mock',
          avatarBg: 'linear-gradient(135deg, #10b981 0%, #059669 100%)',
          initial: 'P'
        },
        timestamp: 'Today, 03:30 PM',
        note: '14 retail sales',
        simulated: true
      },
      {
        txnId: 'TXN-MOCK-BIZ-882019',
        utr: '628955101102',
        amount: 6400,
        type: 'debit',
        category: 'Inventory',
        merchant: {
          id: 'biz_pack',
          name: 'PackCraft Corrugated Co.',
          upiId: 'packcraft@mock',
          avatarBg: 'linear-gradient(135deg, #f59e0b 0%, #d97706 100%)',
          initial: 'P'
        },
        timestamp: 'Yesterday, 05:15 PM',
        note: 'Packaging boxes restock',
        simulated: true
      }
    ]
  }
};

export const STUDENT_DEMO_PROFILES = {
  student_hostel: {
    profileId: 'student_hostel',
    label: 'Student A • Hostel',
    eyebrow: 'Hey Hostel Student, ready for class?',
    initialBalance: 2450,
    secondaryPill: 'Food left: ₹350',
    moduleOverrides: {
      foodBudget: { budget: 2000, baseSpent: 1650 },
      travelPass: { metroBalance: 420, monthlyTravelCap: 800, travelSpent: 160 }
    },
    initialTransactions: [
      {
        txnId: 'TXN-MOCK-STU-A1',
        utr: '628994827104',
        amount: 250,
        type: 'debit',
        status: 'successful',
        paymentSource: 'google_pay',
        bankAccountId: 'bank_state_4321',
        bankAccountLabel: 'State Mock Bank •••• 4321',
        category: 'Food',
        merchant: {
          id: 'cafeteria',
          name: 'Campus Cafeteria Mock',
          upiId: 'cafeteria@mockupi',
          avatarBg: 'linear-gradient(135deg, #f59e0b 0%, #d97706 100%)',
          initial: 'C'
        },
        timestamp: new Date(Date.now() - 2 * 3_600_000).toISOString(),
        note: 'Canteen lunch combo'
      },
      {
        txnId: 'TXN-MOCK-STU-A-PEND',
        utr: '628994827299',
        amount: 299,
        type: 'debit',
        status: 'pending',
        paymentSource: 'phonepe',
        bankAccountId: 'bank_state_4321',
        bankAccountLabel: 'State Mock Bank •••• 4321',
        category: 'Subscription',
        merchant: {
          id: 'campus_wifi',
          name: 'Campus Fiber Wi-Fi',
          upiId: 'campuswifi@mock',
          avatarBg: 'linear-gradient(135deg, #f59e0b 0%, #b45309 100%)',
          initial: 'W'
        },
        timestamp: new Date(Date.now() - 4 * 3_600_000).toISOString(),
        note: 'Hostel Wi-Fi monthly plan (awaiting settlement)'
      },
      {
        txnId: 'TXN-MOCK-STU-A2',
        utr: '628994810293',
        amount: 320,
        type: 'debit',
        status: 'successful',
        paymentSource: 'finos',
        bankAccountId: 'bank_state_4321',
        bankAccountLabel: 'State Mock Bank •••• 4321',
        category: 'Bill Split Settlement',
        merchant: {
          id: 'hostel_split',
          name: 'Hostel Mess & Pizza Split',
          upiId: 'kabir.hostel@mock',
          avatarBg: 'linear-gradient(135deg, #6366f1 0%, #4f46e5 100%)',
          initial: 'H'
        },
        timestamp: new Date(Date.now() - 22 * 3_600_000).toISOString(),
        note: 'Hostel group dinner share'
      },
      {
        txnId: 'TXN-MOCK-STU-A-FAIL',
        utr: '628994810140',
        amount: 140,
        type: 'debit',
        status: 'failed',
        paymentSource: 'paytm',
        bankAccountId: 'bank_state_4321',
        bankAccountLabel: 'State Mock Bank •••• 4321',
        category: 'Food',
        merchant: {
          id: 'caf_express',
          name: 'Cafeteria Express Counter',
          upiId: 'cafexpress@mock',
          avatarBg: 'linear-gradient(135deg, #ef4444 0%, #b91c1c 100%)',
          initial: 'C'
        },
        timestamp: new Date(Date.now() - 28 * 3_600_000).toISOString(),
        note: 'Gateway timeout during peak hour'
      },
      {
        txnId: 'TXN-MOCK-STU-A4',
        utr: '628994808210',
        amount: 210,
        type: 'debit',
        status: 'successful',
        paymentSource: 'google_pay',
        bankAccountId: 'bank_hdfc_7712',
        bankAccountLabel: 'Campus Savings Mock •••• 7712',
        category: 'Food',
        merchant: {
          id: 'catering',
          name: 'Catering Events Demo',
          upiId: 'cateringdemo@mock',
          avatarBg: 'linear-gradient(135deg, #10b981 0%, #059669 100%)',
          initial: 'C'
        },
        timestamp: new Date(Date.now() - 50 * 3_600_000).toISOString(),
        note: 'Club catering snacks'
      },
      {
        txnId: 'TXN-MOCK-STU-A-REF-CR',
        utr: '628994801351',
        amount: 350,
        type: 'credit',
        status: 'successful',
        paymentSource: 'finos',
        bankAccountId: 'bank_state_4321',
        bankAccountLabel: 'State Mock Bank •••• 4321',
        category: 'Books',
        subcategory: 'Refund',
        originalTxnId: 'TXN-MOCK-STU-A-REF-ORIG',
        merchant: {
          id: 'bookstore_ref',
          name: 'College Bookstore Demo (Refund)',
          upiId: 'bookstore@mockupi',
          avatarBg: 'linear-gradient(135deg, #10b981 0%, #059669 100%)',
          initial: 'B'
        },
        timestamp: new Date(Date.now() - 70 * 3_600_000).toISOString(),
        note: 'Refund for cancelled lab manual order'
      },
      {
        txnId: 'TXN-MOCK-STU-A-REF-ORIG',
        utr: '628994801350',
        amount: 350,
        type: 'debit',
        status: 'refunded',
        refundedByTxnId: 'TXN-MOCK-STU-A-REF-CR',
        paymentSource: 'finos',
        bankAccountId: 'bank_state_4321',
        bankAccountLabel: 'State Mock Bank •••• 4321',
        category: 'Books',
        merchant: {
          id: 'bookstore',
          name: 'College Bookstore Demo',
          upiId: 'bookstore@mockupi',
          avatarBg: 'linear-gradient(135deg, #6366f1 0%, #4f46e5 100%)',
          initial: 'B'
        },
        timestamp: new Date(Date.now() - 75 * 3_600_000).toISOString(),
        note: 'Lab manual pre-order (refunded)'
      }
    ]
  },
  student_dayscholar: {
    profileId: 'student_dayscholar',
    label: 'Student B • Day Scholar',
    eyebrow: 'Hey Day Scholar, smooth commute today?',
    initialBalance: 2850,
    secondaryPill: 'Metro pass: ₹110',
    moduleOverrides: {
      foodBudget: { budget: 2000, baseSpent: 390 },
      travelPass: { metroBalance: 110, monthlyTravelCap: 1500, travelSpent: 1350 },
      settledSplitIds: ['split_pizza']
    },
    initialTransactions: [
      {
        txnId: 'TXN-MOCK-STU-B1',
        utr: '628994899001',
        amount: 450,
        type: 'debit',
        status: 'completed',
        category: 'Fuel',
        merchant: {
          id: 'fuel_demo',
          name: 'Highway Fuel Station Demo',
          upiId: 'fuelhub@mock',
          avatarBg: 'linear-gradient(135deg, #6366f1 0%, #4f46e5 100%)',
          initial: 'F'
        },
        timestamp: 'Today, 08:45 AM',
        note: 'Scooter fuel refill'
      },
      {
        txnId: 'TXN-MOCK-STU-B2',
        utr: '628994899002',
        amount: 300,
        type: 'debit',
        status: 'completed',
        category: 'Travel',
        merchant: {
          id: 'metro_demo',
          name: 'City Metro Smart Pass',
          upiId: 'metrotransit@mock',
          avatarBg: 'linear-gradient(135deg, #4f46e5 0%, #3730a3 100%)',
          initial: 'M'
        },
        timestamp: 'Yesterday, 06:15 PM',
        note: 'Commute smart card recharge'
      }
    ]
  }
};

export function getPersonaConfig(personaId) {
  return PERSONA_CONFIGS[personaId] || PERSONA_CONFIGS.student;
}
