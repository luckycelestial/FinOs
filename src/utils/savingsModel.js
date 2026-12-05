import { PERSONA_CONFIGS } from '../config/personaEngine';

export function getDefaultGoalsForProfile(personaId, profileId) {
  if (profileId === 'velraj' || personaId === 'business') {
    return [
      { id: 'sav_biz_buffer', title: 'Working Capital Buffer', target: 100000, saved: 62000, boostAmount: 2000 },
      { id: 'sav_gst_reserve', title: 'GST & Tax Reserve', target: 75000, saved: 41000, boostAmount: 1500 },
      { id: 'sav_equip', title: 'Store & Equipment Upgrade', target: 50000, saved: 18500, boostAmount: 1000 }
    ];
  }
  if (profileId === 'vikram' || personaId === 'parent') {
    return [
      { id: 'sav_edu', title: 'Child Education Corpus', target: 150000, saved: 84000, boostAmount: 2500 },
      { id: 'sav_fam_emerg', title: 'Family Emergency Fund', target: 100000, saved: 65000, boostAmount: 2000 },
      { id: 'sav_home', title: 'Annual Family Holiday', target: 60000, saved: 24000, boostAmount: 1000 }
    ];
  }
  if (personaId === 'student' || personaId === 'teenager') {
    const teenGoals = PERSONA_CONFIGS.teenager?.modules?.find((m) => m.id === 'savings_goals')?.data?.goals;
    if (Array.isArray(teenGoals) && teenGoals.length > 0) {
      return teenGoals;
    }
  }
  // ramesh, ashok, professional, standard default
  return [
    { id: 'sav_emerg', title: 'Emergency Reserve (6M)', target: 50000, saved: 28000, boostAmount: 1000 },
    { id: 'sav_travel', title: 'Travel & Getaway Fund', target: 30000, saved: 12500, boostAmount: 500 },
    { id: 'sav_health', title: 'Medical & Insurance Buffer', target: 25000, saved: 14000, boostAmount: 500 }
  ];
}

export function getMergedSavingsGoals(personaId, profileId, moduleState = {}) {
  const defaults = getDefaultGoalsForProfile(personaId, profileId);
  const customGoals = Array.isArray(moduleState?.customGoals) ? moduleState.customGoals : [];
  const boosts = moduleState?.goalBoosts || {};
  return [...defaults, ...customGoals].map((g) => {
    const delta = Number(boosts[g.id] || 0);
    const currentSaved = Math.max(0, Math.min(Number(g.target || 0), Number(g.saved || 0) + delta));
    const pct = g.target > 0 ? Math.min(100, Math.round((currentSaved / g.target) * 100)) : 0;
    return {
      ...g,
      currentSaved,
      pct,
      isComplete: currentSaved >= Number(g.target || 0)
    };
  });
}

export function computeSavingsSummary(personaId, profileId, moduleState = {}) {
  const goals = getMergedSavingsGoals(personaId, profileId, moduleState);
  const totalSaved = goals.reduce((s, g) => s + g.currentSaved, 0);
  const totalTarget = goals.reduce((s, g) => s + Number(g.target || 0), 0);
  const overallPct = totalTarget > 0 ? Math.min(100, Math.round((totalSaved / totalTarget) * 100)) : 0;
  return { goals, totalSaved, totalTarget, overallPct };
}
