// Financial Future Timeline, Weekly Quantile Band & Cash-Flow Forecast Engine (Pure JS)
// Produces seasonal-naive + empirical residual quantile bands (P10/P25/P50/P75/P90/P95/P975)
// per category & net cash, shortfall date from P10 vs safety buffer, and scenario simulations.

import { toPaise, formatPaiseINR } from './money.js';
import { buildWeeklyCategoryView } from './transactionService.js';

function addDaysIso(baseDate, offsetDays) {
  const d = new Date(baseDate.getTime() + offsetDays * 86_400_000);
  return d.toISOString().slice(0, 10);
}

/**
 * Conformal / Weibull finite-sample empirical quantile (order statistic q*(n+1)).
 * Inside sample support uses linear interpolation of order statistics;
 * beyond sample extremes (when q*(n+1) < 1 or > n on small samples), applies finite-sample RMS tail scaling
 * so extreme bands (e.g. P2.5 / P95 / P97.5) stay calibrated without under-covering.
 */
export function empiricalQuantile(sortedValues, q) {
  if (!sortedValues || sortedValues.length === 0) return 0;
  if (sortedValues.length === 1) return sortedValues[0];
  const n = sortedValues.length;
  const rawPos = q * (n + 1) - 1;
  if (rawPos >= 0 && rawPos <= n - 1) {
    const lo = Math.floor(rawPos);
    const hi = Math.ceil(rawPos);
    const frac = rawPos - lo;
    return sortedValues[lo] * (1 - frac) + sortedValues[hi] * frac;
  }

  // Finite-sample tail extrapolation when n is smaller than 1 / min(q, 1 - q) - 1
  const median = empiricalQuantile(sortedValues, 0.5);
  const rms = Math.sqrt(
    sortedValues.reduce((s, v) => s + (v - median) ** 2, 0) / Math.max(1, n - 1)
  );
  // Inverse-normal z approx for 2.5% (1.96), 5% (1.645), 10% (1.28)
  const absZ = q <= 0.025 || q >= 0.975 ? 1.96 : q <= 0.05 || q >= 0.95 ? 1.645 : 1.28;
  if (rawPos < 0) {
    return Math.min(sortedValues[0], median - absZ * rms);
  }
  return Math.max(sortedValues[n - 1], median + absZ * rms);
}

/**
 * Seasonal-naive forecast + empirical residual quantile bands for a 1D chronological weekly series.
 */
export function forecastWeeklySeriesQuantiles(
  series = [],
  { horizonWeeks = 4, seasonalPeriod = 4, nonNegative = true } = {}
) {
  const n = series.length;
  if (n === 0) {
    return {
      sampleWeeks: 0,
      residualCount: 0,
      seasonalPeriodUsed: 1,
      residuals: [],
      horizon: Array.from({ length: horizonWeeks }, (_, idx) => ({
        step: idx + 1,
        baselinePaise: 0,
        p025Paise: 0,
        p10Paise: 0,
        p25Paise: 0,
        p50Paise: 0,
        p75Paise: 0,
        p90Paise: 0,
        p95Paise: 0,
        p975Paise: 0
      }))
    };
  }

  const effPeriod = n >= seasonalPeriod + 1 ? seasonalPeriod : 1;
  const residuals = [];

  if (n >= 2) {
    for (let i = effPeriod; i < n; i++) {
      const yHat = series[i - effPeriod];
      residuals.push(series[i] - yHat);
    }
  }

  // Cold-start spread estimate if fewer than 2 weeks have any history
  let sortedResiduals;
  let estimatedResiduals = false;
  if (residuals.length > 0) {
    sortedResiduals = [...residuals].sort((a, b) => a - b);
  } else {
    estimatedResiduals = true;
    const anchor = Math.abs(series[0] || 0);
    const spread = Math.max(toPaise(50), Math.round(anchor * 0.25));
    sortedResiduals = [-spread, 0, spread];
  }

  const q025 = empiricalQuantile(sortedResiduals, 0.025);
  const q10 = empiricalQuantile(sortedResiduals, 0.10);
  const q25 = empiricalQuantile(sortedResiduals, 0.25);
  const q50 = empiricalQuantile(sortedResiduals, 0.50);
  const q75 = empiricalQuantile(sortedResiduals, 0.75);
  const q90 = empiricalQuantile(sortedResiduals, 0.90);
  const q95 = empiricalQuantile(sortedResiduals, 0.95);
  const q975 = empiricalQuantile(sortedResiduals, 0.975);

  const clampVal = (v) => (nonNegative ? Math.max(0, Math.round(v)) : Math.round(v));

  const horizon = [];
  for (let h = 1; h <= horizonWeeks; h++) {
    const seasonalIdx = n >= effPeriod
      ? n - effPeriod + ((h - 1) % effPeriod)
      : n - 1;
    const baselinePaise = series[Math.max(0, Math.min(n - 1, seasonalIdx))];

    horizon.push({
      step: h,
      baselinePaise: Math.round(baselinePaise),
      p025Paise: clampVal(baselinePaise + q025),
      p10Paise: clampVal(baselinePaise + q10),
      p25Paise: clampVal(baselinePaise + q25),
      p50Paise: clampVal(baselinePaise + q50),
      p75Paise: clampVal(baselinePaise + q75),
      p90Paise: clampVal(baselinePaise + q90),
      p95Paise: clampVal(baselinePaise + q95),
      p975Paise: clampVal(baselinePaise + q975)
    });
  }

  return {
    sampleWeeks: n,
    residualCount: residuals.length,
    estimatedResiduals,
    seasonalPeriodUsed: effPeriod,
    residuals,
    horizon
  };
}

export function resolveSafetyBufferPaise(profile, financialSnapshot, explicitBufferPaise = null) {
  if (typeof explicitBufferPaise === 'number' && Number.isFinite(explicitBufferPaise)) {
    return Math.max(0, Math.round(explicitBufferPaise));
  }
  const modules = financialSnapshot?.modules || {};
  if (typeof modules.cashFlow?.safetyBufferPaise === 'number') {
    return Math.max(0, Math.round(modules.cashFlow.safetyBufferPaise));
  }
  if (typeof modules.cashFlow?.safetyBuffer === 'number') {
    return toPaise(modules.cashFlow.safetyBuffer);
  }
  const persona = profile?.identity?.persona || 'student';
  if (persona === 'business') return toPaise(25000);
  if (persona === 'professional') return toPaise(10000);
  if (persona === 'parent') return toPaise(5000);
  if (persona === 'teenager') return toPaise(250);
  return toPaise(500);
}

/**
 * Builds per-category and net-cash weekly quantile bands from derived weekly state view.
 */
export function buildWeeklyQuantileBands({
  weeklyView,
  startingBalancePaise = 0,
  safetyBufferPaise = 0,
  horizonWeeks = 13,
  seasonalPeriod = 4,
  schedule = null,
  scenario = null,
  baseDate = new Date()
}) {
  const weeks = weeklyView?.weeks || [];
  const categoriesSet = new Set();
  for (const w of weeks) {
    for (const cat of Object.keys(w.byCategoryPaise || {})) {
      categoriesSet.add(cat);
    }
  }

  const categoryBands = {};
  const latestWeek = weeks[weeks.length - 1] || null;

  for (const cat of [...categoriesSet].sort()) {
    const series = weeks.map((w) => Number(w.byCategoryPaise?.[cat] || 0));
    const qRes = forecastWeeklySeriesQuantiles(series, {
      horizonWeeks,
      seasonalPeriod,
      nonNegative: true
    });
    // Out-of-sample P95 threshold for the current week (trained strictly on weeks prior to current week to prevent leakage)
    const priorSeries = series.length >= 2 ? series.slice(0, -1) : series;
    const currentWeekQRes = forecastWeeklySeriesQuantiles(priorSeries, {
      horizonWeeks: 1,
      seasonalPeriod,
      nonNegative: true
    });
    const nextWeek = qRes.horizon[0] || {};
    const curWeekPred = currentWeekQRes.horizon[0] || nextWeek;
    categoryBands[cat] = {
      category: cat,
      sampleWeeks: qRes.sampleWeeks,
      priorSampleWeeks: priorSeries.length,
      residualCount: qRes.residualCount,
      estimatedResiduals: qRes.estimatedResiduals,
      seasonalPeriodUsed: qRes.seasonalPeriodUsed,
      currentWeekActualPaise: Number(latestWeek?.byCategoryPaise?.[cat] || 0),
      currentWeekP95ThresholdPaise: curWeekPred.p95Paise ?? 0,
      p10Paise: nextWeek.p10Paise ?? 0,
      p25Paise: nextWeek.p25Paise ?? 0,
      p50Paise: nextWeek.p50Paise ?? 0,
      p75Paise: nextWeek.p75Paise ?? 0,
      p90Paise: nextWeek.p90Paise ?? 0,
      p95ThresholdPaise: nextWeek.p95Paise ?? 0,
      horizonWeeks: qRes.horizon.map((h) => ({
        week: `W${h.step}`,
        weekStart: addDaysIso(baseDate, (h.step - 1) * 7),
        ...h
      }))
    };
  }

  // Derive net cash weekly series: use historical observed netCashPaise; augment with schedule delta when seed history < 3 weeks
  let netSeries = weeks.map((w) => Number(w.netCashPaise || 0));
  if (netSeries.length < 3 && schedule) {
    const schedWeeklyNet = [];
    for (let w = 0; w < 4; w++) {
      const startDay = w * 7 + 1;
      const endDay = (w + 1) * 7;
      let inflow = 0;
      let outflow = schedule.dailyDiscretionaryPaise * 7;
      for (const inc of schedule.expectedIncome || []) {
        if (inc.dayOffset >= startDay && inc.dayOffset <= endDay) inflow += inc.amountPaise;
      }
      for (const com of schedule.commitments || []) {
        if (com.dayOffset >= startDay && com.dayOffset <= endDay) outflow += com.amountPaise;
      }
      schedWeeklyNet.push(inflow - outflow);
    }
    netSeries = [...schedWeeklyNet, ...netSeries];
  }

  const netQuantiles = forecastWeeklySeriesQuantiles(netSeries, {
    horizonWeeks,
    seasonalPeriod,
    nonNegative: false
  });

  // Accumulate P10 / P50 / P90 cash trajectories against safetyBufferPaise
  let runP10 = startingBalancePaise;
  let runP50 = startingBalancePaise;
  let runP90 = startingBalancePaise;
  let p10ShortfallDate = null;
  let minP10BalancePaise = startingBalancePaise;

  const netCashBands = netQuantiles.horizon.map((h, idx) => {
    let adj = 0;
    if (scenario?.type === 'collect_invoice' && idx === 0 && schedule) {
      adj += scenario.amount
        ? toPaise(scenario.amount)
        : (schedule.uncertainReceivables || []).reduce((s, r) => s + r.amountPaise, 0);
    }
    if (scenario?.type === 'new_purchase' && idx === 0) {
      adj -= toPaise(scenario.amount || 0);
    }

    const netP10 = h.p10Paise + adj;
    const netP50 = h.p50Paise + adj;
    const netP90 = h.p90Paise + adj;

    runP10 += netP10;
    runP50 += netP50;
    runP90 += netP90;

    if (runP10 < minP10BalancePaise) minP10BalancePaise = runP10;
    const weekStart = addDaysIso(baseDate, idx * 7);
    const belowSafetyBuffer = runP10 < safetyBufferPaise;
    if (belowSafetyBuffer && !p10ShortfallDate) {
      p10ShortfallDate = weekStart;
    }

    return {
      week: `W${h.step}`,
      weekStart,
      baselinePaise: h.baselinePaise,
      netP10Paise: netP10,
      netP25Paise: h.p25Paise + adj,
      netP50Paise: netP50,
      netP75Paise: h.p75Paise + adj,
      netP90Paise: netP90,
      netP95Paise: h.p95Paise + adj,
      projectedBalanceP10Paise: runP10,
      projectedBalanceP50Paise: runP50,
      projectedBalanceP90Paise: runP90,
      belowSafetyBuffer
    };
  });

  return {
    method: 'seasonal_naive_empirical_residual_quantiles',
    seasonalPeriodUsed: netQuantiles.seasonalPeriodUsed,
    safetyBufferPaise,
    p10ShortfallDate,
    minP10BalancePaise,
    p10ShortfallAmountPaise: Math.max(0, safetyBufferPaise - minP10BalancePaise),
    categoryBands,
    netCashBands
  };
}

function buildBaselineSchedule(profile, financialSnapshot) {
  const persona = profile?.identity?.persona || 'student';
  const modules = financialSnapshot?.modules || {};
  const commitments = [];
  const expectedIncome = [];
  const uncertainReceivables = [];
  let dailyDiscretionaryPaise = 0;

  if (persona === 'teenager') {
    dailyDiscretionaryPaise = toPaise(60);
    // Weekly allowance every 7 days
    for (let d = 7; d <= 90; d += 7) {
      expectedIncome.push({
        dayOffset: d,
        title: 'Weekly Allowance',
        amountPaise: toPaise(1000),
        sourceType: 'expected_income'
      });
    }
  } else if (persona === 'student') {
    const isDayScholar = profile.profileId === 'student_dayscholar';
    dailyDiscretionaryPaise = isDayScholar ? toPaise(95) : toPaise(110);
    for (let d = 30; d <= 90; d += 30) {
      expectedIncome.push({
        dayOffset: d,
        title: 'Monthly Pocket Money',
        amountPaise: toPaise(3000),
        sourceType: 'expected_income'
      });
    }
    for (const sp of modules.splits || []) {
      if (!sp.settled) {
        commitments.push({
          dayOffset: 2,
          title: `Split: ${sp.title}`,
          amountPaise: toPaise(sp.yourShare || 0),
          sourceType: 'scheduled_commitment'
        });
      }
    }
  } else if (persona === 'professional') {
    dailyDiscretionaryPaise = toPaise(550);
    const salary = modules.salaryCashflow?.monthlySalary || 115000;
    const rent = modules.salaryCashflow?.rentAmount || 24000;
    const rentDue = modules.salaryCashflow?.rentDueDays || 6;

    for (let m = 0; m < 3; m++) {
      expectedIncome.push({
        dayOffset: 26 + m * 30,
        title: 'Monthly Salary Credit',
        amountPaise: toPaise(salary),
        sourceType: 'expected_income'
      });
      commitments.push({
        dayOffset: rentDue + m * 30,
        title: 'Apartment Rent',
        amountPaise: toPaise(rent),
        sourceType: 'scheduled_commitment'
      });
      commitments.push({
        dayOffset: 10 + m * 30,
        title: 'Monthly SIP Contribution',
        amountPaise: toPaise(30000),
        sourceType: 'scheduled_commitment'
      });
    }
    for (const emi of modules.emisSubscriptions?.emis || []) {
      commitments.push({
        dayOffset: emi.dueInDays ?? 3,
        title: emi.title,
        amountPaise: toPaise(emi.amount || 0),
        sourceType: 'scheduled_commitment'
      });
    }
  } else if (persona === 'parent') {
    dailyDiscretionaryPaise = toPaise(450);
    for (let m = 0; m < 3; m++) {
      expectedIncome.push({
        dayOffset: 25 + m * 30,
        title: 'Monthly Household Credit',
        amountPaise: toPaise(35000),
        sourceType: 'expected_income'
      });
      commitments.push({
        dayOffset: 7 + m * 30,
        title: 'Child Weekly/Monthly Allowances',
        amountPaise: toPaise(4000),
        sourceType: 'scheduled_commitment'
      });
    }
    for (const bill of modules.householdBills || []) {
      commitments.push({
        dayOffset: bill.dueInDays ?? 3,
        title: bill.title,
        amountPaise: toPaise(bill.amount || 0),
        sourceType: 'scheduled_commitment'
      });
    }
  } else if (persona === 'business') {
    dailyDiscretionaryPaise = toPaise(3200); // Baseline daily operating expenses
    // Expected daily retail sales inflows (weekdays/weekends baseline)
    for (let d = 1; d <= 91; d++) {
      expectedIncome.push({
        dayOffset: d,
        title: 'Projected Daily Retail Sales',
        amountPaise: toPaise(3600),
        sourceType: 'expected_income'
      });
    }
    // Scheduled supplier & GST/tax outflows causing realistic dip risk in week 1/2
    const upcomingOutflows = modules.cashFlow?.upcomingOutflows ?? 38500;
    commitments.push({
      dayOffset: 5,
      title: 'Supplier Bulk Restock & Logistics',
      amountPaise: toPaise(Math.round(upcomingOutflows * 1.4)),
      sourceType: 'scheduled_commitment'
    });
    commitments.push({
      dayOffset: 8,
      title: 'GST & Vendor Settlement Batch',
      amountPaise: toPaise(45000),
      sourceType: 'scheduled_commitment'
    });
    for (let w = 2; w < 13; w++) {
      commitments.push({
        dayOffset: w * 7 + 3,
        title: `Week ${w + 1} Supplier Restock`,
        amountPaise: toPaise(18000),
        sourceType: 'scheduled_commitment'
      });
    }

    for (const inv of modules.invoices || []) {
      if (!inv.collected) {
        uncertainReceivables.push({
          invoiceId: inv.id,
          client: inv.client,
          amountPaise: toPaise(inv.amount || 0),
          overdue: Boolean(inv.overdue),
          sourceType: 'uncertain_receivable'
        });
      }
    }
  }

  return {
    dailyDiscretionaryPaise,
    expectedIncome,
    commitments,
    uncertainReceivables
  };
}

function runDailySimulation({ startingBalancePaise, schedule, horizonDays, scenario, baseDate }) {
  let runningPaise = startingBalancePaise;
  const incomeEvents = [...schedule.expectedIncome];
  let commitments = [...schedule.commitments];
  let dailyDiscretionary = schedule.dailyDiscretionaryPaise;

  // Apply non-mutating scenario adjustments
  if (scenario) {
    const amountPaise = toPaise(scenario.amount || 0);
    switch (scenario.type) {
      case 'new_purchase':
        commitments.push({
          dayOffset: Math.max(0, Number(scenario.dayOffset ?? 0)),
          title: scenario.label || 'Simulated Purchase',
          amountPaise,
          sourceType: 'simulated_forecast'
        });
        break;
      case 'delay_expense': {
        const delayDays = Math.max(1, Number(scenario.delayDays ?? 14));
        const target = commitments.find((c) => c.dayOffset <= 10);
        if (target) {
          target.dayOffset += delayDays;
        } else {
          dailyDiscretionary = Math.max(0, dailyDiscretionary - Math.round(amountPaise / 14));
        }
        break;
      }
      case 'collect_invoice': {
        let collectedPaise = amountPaise;
        if (!collectedPaise && scenario.invoiceId) {
          const inv = schedule.uncertainReceivables.find((r) => r.invoiceId === scenario.invoiceId);
          collectedPaise = inv ? inv.amountPaise : 0;
        }
        if (!collectedPaise) {
          collectedPaise = schedule.uncertainReceivables.reduce((s, r) => s + r.amountPaise, 0);
        }
        if (collectedPaise > 0) {
          incomeEvents.push({
            dayOffset: 1,
            title: 'Simulated Receivable Collection',
            amountPaise: collectedPaise,
            sourceType: 'simulated_forecast'
          });
        }
        break;
      }
      case 'change_recurring': {
        const deltaDaily = Math.round(toPaise(scenario.deltaMonthlyAmount || 0) / 30);
        dailyDiscretionary = Math.max(0, dailyDiscretionary + deltaDaily);
        break;
      }
      case 'increase_savings': {
        const extraMonthlyPaise = toPaise(scenario.monthlyAmount || scenario.amount || 0);
        for (let d = 5; d <= horizonDays; d += 30) {
          commitments.push({
            dayOffset: d,
            title: 'Additional Savings Contribution',
            amountPaise: extraMonthlyPaise,
            sourceType: 'simulated_forecast'
          });
        }
        break;
      }
      default:
        break;
    }
  }

  let minimumProjectedBalancePaise = runningPaise;
  let firstShortageDate = null;
  let shortageAmountPaise = 0;

  const dailySeries = [];
  const snapshots = {};

  for (let day = 0; day <= horizonDays; day++) {
    const dateStr = addDaysIso(baseDate, day);
    let dayInflowPaise = 0;
    let dayOutflowPaise = day === 0 ? 0 : dailyDiscretionary;

    for (const inc of incomeEvents) {
      if (inc.dayOffset === day) {
        dayInflowPaise += inc.amountPaise;
      }
    }
    for (const com of commitments) {
      if (com.dayOffset === day) {
        dayOutflowPaise += com.amountPaise;
      }
    }

    runningPaise = runningPaise + dayInflowPaise - dayOutflowPaise;

    if (runningPaise < minimumProjectedBalancePaise) {
      minimumProjectedBalancePaise = runningPaise;
    }
    if (runningPaise < 0) {
      if (!firstShortageDate) firstShortageDate = dateStr;
      shortageAmountPaise = Math.max(shortageAmountPaise, Math.abs(runningPaise));
    }

    if (day === 7) snapshots.days7 = runningPaise;
    if (day === 30) snapshots.days30 = runningPaise;
    if (day === 90) snapshots.days90 = runningPaise;

    if (day <= 30) {
      dailySeries.push({
        day,
        date: dateStr,
        inflowPaise: dayInflowPaise,
        outflowPaise: dayOutflowPaise,
        balancePaise: runningPaise,
        isNegative: runningPaise < 0
      });
    }
  }

  return {
    projections: snapshots,
    minimumProjectedBalancePaise,
    firstShortageDate,
    shortageAmountPaise,
    dailySeries
  };
}

export function generateFinancialForecast({
  profile,
  financialSnapshot,
  decisionsByTxn = {},
  weeklyView = null,
  safetyBufferPaise = null,
  scenario = null,
  now = new Date()
}) {
  const baseDate = now instanceof Date ? now : new Date();
  const startingBalancePaise =
    typeof financialSnapshot?.balancePaise === 'number'
      ? financialSnapshot.balancePaise
      : toPaise(financialSnapshot?.balance || 0);

  const hasSufficientData =
    (financialSnapshot?.transactions?.length || 0) > 0 ||
    Object.keys(financialSnapshot?.modules || {}).length > 0;

  if (!hasSufficientData) {
    return {
      insufficientData: true,
      message: 'Insufficient transaction and recurring schedule data to project future cash flow.',
      currentBalancePaise: startingBalancePaise,
      projections: null,
      dailySeries: [],
      weekly13: [],
      categoryBands: {},
      netCashBands: [],
      commitmentsTimeline: [],
      suggestedActions: []
    };
  }

  const persona = profile?.identity?.persona || 'student';
  const schedule = buildBaselineSchedule(profile, financialSnapshot);
  const horizonDays = persona === 'business' ? 91 : 90;
  const derivedWeeklyView =
    weeklyView || buildWeeklyCategoryView(financialSnapshot?.transactions || [], decisionsByTxn);
  const resolvedSafetyBufferPaise = resolveSafetyBufferPaise(profile, financialSnapshot, safetyBufferPaise);

  const baseline = runDailySimulation({
    startingBalancePaise,
    schedule,
    horizonDays,
    scenario: null,
    baseDate
  });

  const baseBands = buildWeeklyQuantileBands({
    weeklyView: derivedWeeklyView,
    startingBalancePaise,
    safetyBufferPaise: resolvedSafetyBufferPaise,
    horizonWeeks: 13,
    seasonalPeriod: 4,
    schedule,
    scenario: null,
    baseDate
  });

  const simulated = scenario
    ? runDailySimulation({
        startingBalancePaise,
        schedule: {
          ...schedule,
          expectedIncome: schedule.expectedIncome.map((x) => ({ ...x })),
          commitments: schedule.commitments.map((x) => ({ ...x })),
          uncertainReceivables: schedule.uncertainReceivables.map((x) => ({ ...x }))
        },
        horizonDays,
        scenario,
        baseDate
      })
    : null;

  const simBands = scenario
    ? buildWeeklyQuantileBands({
        weeklyView: derivedWeeklyView,
        startingBalancePaise,
        safetyBufferPaise: resolvedSafetyBufferPaise,
        horizonWeeks: 13,
        seasonalPeriod: 4,
        schedule,
        scenario,
        baseDate
      })
    : null;

  // Build 13-week projection for Business users
  const weekly13 = [];
  if (persona === 'business') {
    const activeSim = simulated || baseline;
    let wkBal = startingBalancePaise;
    for (let w = 0; w < 13; w++) {
      const startDay = w * 7 + 1;
      const endDay = (w + 1) * 7;
      let inflowPaise = 0;
      let outflowPaise = 0;

      for (const inc of schedule.expectedIncome) {
        if (inc.dayOffset >= startDay && inc.dayOffset <= endDay) inflowPaise += inc.amountPaise;
      }
      if (scenario?.type === 'collect_invoice' && w === 0) {
        const collectAmt = scenario.amount
          ? toPaise(scenario.amount)
          : schedule.uncertainReceivables.reduce((s, r) => s + r.amountPaise, 0);
        inflowPaise += collectAmt;
      }
      for (const com of schedule.commitments) {
        if (com.dayOffset >= startDay && com.dayOffset <= endDay) outflowPaise += com.amountPaise;
      }
      outflowPaise += schedule.dailyDiscretionaryPaise * 7;
      if (scenario?.type === 'new_purchase' && w === 0) {
        outflowPaise += toPaise(scenario.amount || 0);
      }

      wkBal = wkBal + inflowPaise - outflowPaise;
      weekly13.push({
        week: `W${w + 1}`,
        inflowPaise,
        outflowPaise,
        endingBalancePaise: wkBal,
        isNegative: wkBal < 0
      });
    }
    void activeSim;
  }

  const commitmentsTimeline = [
    ...schedule.commitments
      .filter((c) => c.dayOffset <= 30)
      .map((c) => ({
        date: addDaysIso(baseDate, c.dayOffset),
        dayOffset: c.dayOffset,
        title: c.title,
        amountPaise: c.amountPaise,
        direction: 'outflow',
        sourceType: c.sourceType
      })),
    ...schedule.expectedIncome
      .filter((i) => i.dayOffset <= 30)
      .map((i) => ({
        date: addDaysIso(baseDate, i.dayOffset),
        dayOffset: i.dayOffset,
        title: i.title,
        amountPaise: i.amountPaise,
        direction: 'inflow',
        sourceType: i.sourceType
      }))
  ].sort((a, b) => a.dayOffset - b.dayOffset);

  const baseShortfallDate = baseBands.p10ShortfallDate || baseline.firstShortageDate;
  const baseShortfallAmountPaise = baseBands.p10ShortfallDate
    ? Math.max(baseBands.p10ShortfallAmountPaise, baseline.shortageAmountPaise)
    : baseline.shortageAmountPaise;
  const simShortfallDate = simBands
    ? (simBands.p10ShortfallDate || simulated?.firstShortageDate || null)
    : null;
  const simShortfallAmountPaise = simBands
    ? (simBands.p10ShortfallDate
        ? Math.max(simBands.p10ShortfallAmountPaise, simulated?.shortageAmountPaise || 0)
        : (simulated?.shortageAmountPaise || 0))
    : 0;

  const suggestedActions = [];
  const activeShortfall = simBands ? simShortfallDate : baseShortfallDate;
  if (activeShortfall) {
    if (schedule.uncertainReceivables.length > 0) {
      const recTotal = schedule.uncertainReceivables.reduce((s, r) => s + r.amountPaise, 0);
      suggestedActions.push({
        id: 'act_collect_inv',
        label: `Collect ₹${formatPaiseINR(recTotal)} in pending invoices before ${activeShortfall}`,
        scenario: { type: 'collect_invoice' }
      });
    }
    suggestedActions.push({
      id: 'act_delay_exp',
      label: 'Delay next discretionary or non-urgent expense by 14 days',
      scenario: { type: 'delay_expense', delayDays: 14 }
    });
  } else {
    suggestedActions.push({
      id: 'act_boost_save',
      label: 'Projected surplus supports an extra ₹500 monthly savings transfer',
      scenario: { type: 'increase_savings', amount: 500 }
    });
  }

  return {
    insufficientData: false,
    persona,
    forecastType: 'quantile_cashflow_bands',
    method: baseBands.method,
    safetyBufferPaise: baseBands.safetyBufferPaise,
    currentBalancePaise: startingBalancePaise,
    projections: baseline.projections,
    minimumProjectedBalancePaise: baseline.minimumProjectedBalancePaise,
    minP10BalancePaise: baseBands.minP10BalancePaise,
    firstShortageDate: baseShortfallDate,
    p10ShortfallDate: baseBands.p10ShortfallDate,
    shortageAmountPaise: baseShortfallAmountPaise,
    dailySeries: baseline.dailySeries,
    weekly13,
    categoryBands: baseBands.categoryBands,
    netCashBands: baseBands.netCashBands,
    uncertainReceivables: schedule.uncertainReceivables,
    commitmentsTimeline: commitmentsTimeline.slice(0, 8),
    suggestedActions,
    scenarioResult: simulated
      ? {
          scenario,
          projections: simulated.projections,
          minimumProjectedBalancePaise: simulated.minimumProjectedBalancePaise,
          minP10BalancePaise: simBands.minP10BalancePaise,
          firstShortageDate: simShortfallDate,
          p10ShortfallDate: simBands.p10ShortfallDate,
          shortageAmountPaise: simShortfallAmountPaise,
          dailySeries: simulated.dailySeries,
          netCashBands: simBands.netCashBands,
          deltaMinBalancePaise:
            simulated.minimumProjectedBalancePaise - baseline.minimumProjectedBalancePaise,
          shortageResolved: Boolean(baseShortfallDate && !simShortfallDate)
        }
      : null
  };
}
