// Deterministic Financial Future Timeline & Cash-Flow Forecast Engine (Pure JS)
// Computes 7/30/90-day timelines, 13-week business projections, and non-mutating scenario simulations.

import { toPaise, formatPaiseINR } from './money.js';

function addDaysIso(baseDate, offsetDays) {
  const d = new Date(baseDate.getTime() + offsetDays * 86_400_000);
  return d.toISOString().slice(0, 10);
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
      commitmentsTimeline: [],
      suggestedActions: []
    };
  }

  const persona = profile?.identity?.persona || 'student';
  const schedule = buildBaselineSchedule(profile, financialSnapshot);
  const horizonDays = persona === 'business' ? 91 : 90;

  const baseline = runDailySimulation({
    startingBalancePaise,
    schedule,
    horizonDays,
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

  const suggestedActions = [];
  const activeResult = simulated || baseline;
  if (activeResult.firstShortageDate) {
    if (schedule.uncertainReceivables.length > 0) {
      const recTotal = schedule.uncertainReceivables.reduce((s, r) => s + r.amountPaise, 0);
      suggestedActions.push({
        id: 'act_collect_inv',
        label: `Collect ₹${formatPaiseINR(recTotal)} in pending invoices before ${activeResult.firstShortageDate}`,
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
    forecastType: 'deterministic_cashflow',
    currentBalancePaise: startingBalancePaise,
    projections: baseline.projections,
    minimumProjectedBalancePaise: baseline.minimumProjectedBalancePaise,
    firstShortageDate: baseline.firstShortageDate,
    shortageAmountPaise: baseline.shortageAmountPaise,
    dailySeries: baseline.dailySeries,
    weekly13,
    uncertainReceivables: schedule.uncertainReceivables,
    commitmentsTimeline: commitmentsTimeline.slice(0, 8),
    suggestedActions,
    scenarioResult: simulated
      ? {
          scenario,
          projections: simulated.projections,
          minimumProjectedBalancePaise: simulated.minimumProjectedBalancePaise,
          firstShortageDate: simulated.firstShortageDate,
          shortageAmountPaise: simulated.shortageAmountPaise,
          dailySeries: simulated.dailySeries,
          deltaMinBalancePaise:
            simulated.minimumProjectedBalancePaise - baseline.minimumProjectedBalancePaise,
          shortageResolved: Boolean(baseline.firstShortageDate && !simulated.firstShortageDate)
        }
      : null
  };
}
