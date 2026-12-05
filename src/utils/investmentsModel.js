export function getDefaultFundsForProfile(personaId, profileId) {
  if (profileId === 'velraj' || personaId === 'business') {
    return [
      { id: 'inv_ppfas', name: 'Parag Parikh Flexi Cap', upiId: 'ppfas.sip@mock', category: 'Flexi-Cap', value: 240000, monthlySip: 10000, returnPct: '+16.2%' },
      { id: 'inv_liquid', name: 'HDFC Liquid Treasury Fund', upiId: 'liquid.treasury@mock', category: 'Debt', value: 185000, monthlySip: 15000, returnPct: '+7.4%' },
      { id: 'inv_nifty', name: 'Nifty 50 Index Direct', upiId: 'nifty50.sip@mock', category: 'Index', value: 115000, monthlySip: 5000, returnPct: '+14.8%' }
    ];
  }
  if (profileId === 'vikram' || personaId === 'parent') {
    return [
      { id: 'inv_nifty', name: 'Nifty 50 Index Direct', upiId: 'nifty50.sip@mock', category: 'Index', value: 235000, monthlySip: 12000, returnPct: '+15.4%' },
      { id: 'inv_ppfas', name: 'Parag Parikh Flexi Cap', upiId: 'ppfas.sip@mock', category: 'Flexi-Cap', value: 175000, monthlySip: 8000, returnPct: '+16.8%' },
      { id: 'inv_debt', name: 'Short-Term Debt & Gold', upiId: 'debtgold.sip@mock', category: 'Debt', value: 75000, monthlySip: 5000, returnPct: '+8.1%' }
    ];
  }
  return [
    { id: 'inv_nifty', name: 'Nifty 50 Index Direct', upiId: 'nifty50.sip@mock', category: 'Index', value: 120000, monthlySip: 5000, returnPct: '+14.2%' },
    { id: 'inv_ppfas', name: 'Parag Parikh Flexi Cap', upiId: 'ppfas.sip@mock', category: 'Flexi-Cap', value: 85000, monthlySip: 3500, returnPct: '+15.9%' },
    { id: 'inv_debt', name: 'Liquid Emergency Fund', upiId: 'liquid.sip@mock', category: 'Debt', value: 45000, monthlySip: 2000, returnPct: '+7.1%' }
  ];
}

export function getMergedInvestmentPortfolio(personaId, profileId, moduleState = {}) {
  const defaults = getDefaultFundsForProfile(personaId, profileId);
  const customFunds = Array.isArray(moduleState?.customFunds) ? moduleState.customFunds : [];
  const sipAdditions = moduleState?.sipAdditions || {};
  const sipPaused = moduleState?.sipPaused || {};

  const funds = [...defaults, ...customFunds].map((f) => {
    const delta = Number(sipAdditions[f.id] || 0);
    const liveValue = Math.max(0, Number(f.value || 0) + delta);
    const isPaused = Boolean(sipPaused[f.id]);
    return {
      ...f,
      liveValue,
      isPaused
    };
  });

  const totalValue = funds.reduce((s, f) => s + f.liveValue, 0);
  const totalMonthlySip = funds
    .filter((f) => !f.isPaused)
    .reduce((s, f) => s + Number(f.monthlySip || 0), 0);

  const byCategory = {};
  for (const f of funds) {
    const cat = f.category || 'Index';
    byCategory[cat] = (byCategory[cat] || 0) + f.liveValue;
  }

  const palette = {
    Index: '#00b9f1',
    'Flexi-Cap': '#00b976',
    Debt: '#f59e0b'
  };

  const allocation = Object.entries(byCategory).map(([label, amount]) => ({
    label,
    amount,
    pct: totalValue > 0 ? Math.round((amount / totalValue) * 100) : 0,
    color: palette[label] || '#6366f1'
  }));

  return {
    funds,
    totalValue,
    totalMonthlySip,
    allocation
  };
}
