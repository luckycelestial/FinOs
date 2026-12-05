// Context-Aware Financial Assistant Service (Pure JS — Zero Express Imports)
// All monetary calculations are executed by deterministic domain tools.
// Never mutates balances or executes payments; works fully without an LLM API key.

import { toPaise, formatPaiseINR } from './money.js';
import { summarizeEntityExpenses } from './categorizationEngine.js';
import { evaluateProfileDashboard } from './contextService.js';
import { assessPayment } from './preflightEngine.js';
import { generateFinancialForecast } from './forecastEngine.js';
import { detectTransactionAnomalies } from './anomalyEngine.js';

function extractRupeeAmount(question) {
  const match = String(question || '').match(/₹?\s*(\d[\d,]*(?:\.\d{1,2})?)/);
  if (!match) return null;
  const num = Number(match[1].replace(/,/g, ''));
  return Number.isFinite(num) && num > 0 ? num : null;
}

export function runAssistantTools({
  question,
  profile,
  financialSnapshot,
  events = [],
  approvals = [],
  learnedRules = {},
  businessGraph = null,
  now = new Date()
}) {
  const q = String(question || '').trim();
  const qLower = q.toLowerCase();
  const toolsUsed = [];
  const calculations = {};

  const balancePaise =
    typeof financialSnapshot?.balancePaise === 'number'
      ? financialSnapshot.balancePaise
      : toPaise(financialSnapshot?.balance || 0);
  const transactions = financialSnapshot?.transactions || [];
  const modules = financialSnapshot?.modules || {};

  // Always available core tools
  const toolHandlers = {
    get_balance: () => {
      toolsUsed.push('get_balance');
      return { balancePaise, formatted: `₹${formatPaiseINR(balancePaise)}` };
    },
    get_transactions: () => {
      toolsUsed.push('get_transactions');
      return transactions.slice(0, 10);
    },
    get_category_expenses: () => {
      toolsUsed.push('get_category_expenses');
      return summarizeEntityExpenses(transactions);
    },
    get_budget_utilization: () => {
      toolsUsed.push('get_budget_utilization');
      return {
        foodBudget: modules.foodBudget || null,
        travelPass: modules.travelPass || null,
        spendingLimit: modules.spendingLimit || null,
        familyBudget: modules.familyBudget || null
      };
    },
    get_upcoming_commitments: () => {
      toolsUsed.push('get_upcoming_commitments');
      return {
        emis: modules.emisSubscriptions?.emis || [],
        householdBills: modules.householdBills || [],
        splits: (modules.splits || []).filter((s) => !s.settled),
        rent: modules.salaryCashflow?.rentAmount || null,
        businessOutflows: modules.cashFlow?.upcomingOutflows || null,
        supplierPayables: (businessGraph?.suppliers || []).filter((s) => s.status !== 'settled')
      };
    },
    get_cashflow_forecast: (scenario = null) => {
      toolsUsed.push('get_cashflow_forecast');
      return generateFinancialForecast({ profile, financialSnapshot, scenario, now });
    },
    get_savings_goals: () => {
      toolsUsed.push('get_savings_goals');
      return modules.savingsGoals || [];
    },
    get_pending_approvals: () => {
      toolsUsed.push('get_pending_approvals');
      return approvals.filter((a) => a.status === 'pending');
    },
    get_business_invoices: () => {
      toolsUsed.push('get_business_invoices');
      const moduleInvoices = (modules.invoices || []).filter((i) => !i.collected);
      const graphReceivables = (businessGraph?.customers || [])
        .filter((c) => c.status !== 'settled')
        .map((c) => ({
          id: c.id,
          client: c.name,
          amount: Number(c.amount || 0),
          overdue: c.status === 'overdue',
          source: 'neo4j'
        }));
      const seen = new Set(moduleInvoices.map((i) => i.id));
      return [...moduleInvoices, ...graphReceivables.filter((g) => !seen.has(g.id))];
    },
    get_ranking_explanations: () => {
      toolsUsed.push('get_ranking_explanations');
      return evaluateProfileDashboard({ profile, financialSnapshot, events, now });
    },
    simulate_purchase_impact: (amountRupees) => {
      toolsUsed.push('simulate_purchase_impact');
      const amountPaise = toPaise(amountRupees);
      const assessment = assessPayment({
        profile,
        financialSnapshot,
        merchant: { name: 'Simulated Purchase', upiId: 'sim@mock', category: 'General' },
        amountPaise,
        learnedRules,
        now
      });
      const forecast = generateFinancialForecast({
        profile,
        financialSnapshot,
        scenario: { type: 'new_purchase', amount: amountRupees, dayOffset: 0 },
        now
      });
      return { assessment, forecast };
    }
  };

  let answer = '';
  const disclaimer = 'Calculated deterministically from demo financial state. No payment was executed.';

  // Intent routing to deterministic tools
  if (/afford|buy|purchase|spend.*₹?\d|simulate/i.test(qLower)) {
    const bal = toolHandlers.get_balance();
    const amount = extractRupeeAmount(q) ?? 500;
    const impact = toolHandlers.simulate_purchase_impact(amount);
    calculations.balance = bal;
    calculations.purchaseSimulation = impact.assessment.summary;

    const warnings = impact.assessment.checks
      .filter((c) => c.level === 'warning' || c.level === 'blocking')
      .map((c) => c.message);

    if (!impact.assessment.allowedToProceed) {
      answer = `You cannot complete a ₹${amount.toLocaleString('en-IN')} purchase right now (balance: ${bal.formatted}). ${warnings.join(' ')}`;
    } else if (warnings.length > 0) {
      answer = `Your balance (${bal.formatted}) covers ₹${amount.toLocaleString('en-IN')}, leaving ₹${formatPaiseINR(impact.assessment.summary.postPaymentBalancePaise)}. Note: ${warnings.join(' ')}`;
    } else {
      const minProj = impact.forecast.scenarioResult?.minimumProjectedBalancePaise ?? bal.balancePaise;
      answer = `Yes — ₹${amount.toLocaleString('en-IN')} fits within your current balance (${bal.formatted}), leaving ₹${formatPaiseINR(impact.assessment.summary.postPaymentBalancePaise)} now and a projected minimum balance of ₹${formatPaiseINR(minProj)} over the forecast window.`;
    }
  } else if (/how much.*spend today|safe.*spend|spend today/i.test(qLower)) {
    const bal = toolHandlers.get_balance();
    const commitments = toolHandlers.get_upcoming_commitments();
    const budget = toolHandlers.get_budget_utilization();

    let committedPaise = 0;
    for (const e of commitments.emis) committedPaise += toPaise(e.amount || 0);
    for (const b of commitments.householdBills) committedPaise += toPaise(b.amount || 0);
    for (const s of commitments.splits) committedPaise += toPaise(s.yourShare || 0);
    if (commitments.businessOutflows) committedPaise += toPaise(commitments.businessOutflows);

    const safePaise = Math.max(0, bal.balancePaise - committedPaise);
    calculations.safeSpendPaise = safePaise;
    calculations.committedPaise = committedPaise;

    let extra = '';
    if (budget.foodBudget) {
      const foodLeft = Math.max(0, budget.foodBudget.budget - budget.foodBudget.spent);
      extra = ` Remaining food budget is ₹${foodLeft.toLocaleString('en-IN')}.`;
    } else if (budget.spendingLimit) {
      const limLeft = Math.max(0, budget.spendingLimit.limit - budget.spendingLimit.spent);
      extra = ` Weekly guardrail remaining is ₹${limLeft.toLocaleString('en-IN')}.`;
    }

    answer = `With ${bal.formatted} available and ₹${formatPaiseINR(committedPaise)} in upcoming tracked commitments, your safe discretionary headroom is ₹${formatPaiseINR(safePaise)}.${extra}`;
  } else if (/overspend|where.*spend|category|categories|unusual/i.test(qLower)) {
    const expenses = toolHandlers.get_category_expenses();
    const budget = toolHandlers.get_budget_utilization();
    const anomalies = detectTransactionAnomalies({ transactions, profileId: profile.profileId, now });
    calculations.expenses = expenses;
    calculations.anomalies = anomalies.alerts;

    const sortedCats = Object.entries(expenses.byCategoryPaise).sort(([, a], [, b]) => b - a);
    if (sortedCats.length === 0) {
      answer = 'There is insufficient completed expense data to determine overspending categories.';
    } else {
      const [topCat, topPaise] = sortedCats[0];
      const parts = [`Your highest expense category is ${topCat} (₹${formatPaiseINR(topPaise)}).`];
      if (budget.foodBudget) {
        const pct = Math.round((budget.foodBudget.spent / budget.foodBudget.budget) * 100);
        if (pct >= 75) parts.push(`Food budget is ${pct}% utilized (₹${budget.foodBudget.spent} of ₹${budget.foodBudget.budget}).`);
      }
      if (anomalies.alerts.length > 0) {
        parts.push(`Alert: ${anomalies.alerts[0].message}`);
      }
      answer = parts.join(' ');
    }
  } else if (/rent|emi|bill|enough money/i.test(qLower)) {
    const bal = toolHandlers.get_balance();
    const commitments = toolHandlers.get_upcoming_commitments();
    const forecast = toolHandlers.get_cashflow_forecast();
    calculations.balance = bal;
    calculations.commitments = commitments;

    const neededPaise =
      (commitments.rent ? toPaise(commitments.rent) : 0) +
      commitments.emis.reduce((s, e) => s + toPaise(e.amount || 0), 0) +
      commitments.householdBills.reduce((s, b) => s + toPaise(b.amount || 0), 0);

    if (neededPaise === 0) {
      answer = `No rent, EMI, or utility bills are scheduled on this profile. Current balance is ${bal.formatted}.`;
    } else if (bal.balancePaise >= neededPaise) {
      answer = `Yes — your current balance (${bal.formatted}) covers ₹${formatPaiseINR(neededPaise)} in tracked rent/EMI/bill commitments, with projected 30-day balance of ₹${formatPaiseINR(forecast.projections?.days30 ?? bal.balancePaise)}.`;
    } else {
      const gap = neededPaise - bal.balancePaise;
      answer = `You are currently short by ₹${formatPaiseINR(gap)} against ₹${formatPaiseINR(neededPaise)} in upcoming rent/EMI/bill commitments (balance: ${bal.formatted}).`;
    }
  } else if (/why.*feature|dashboard|rank|priorit/i.test(qLower)) {
    const dash = toolHandlers.get_ranking_explanations();
    const topModId = dash.rankedModuleIds[0];
    const topExp = dash.rankingExplanations[topModId];
    calculations.topFeature = topModId;
    calculations.explanation = topExp;

    answer = topExp
      ? `Your #1 prioritized module is "${topModId}" (score ${topExp.score.toFixed(1)}/100): ${topExp.reason} Components — Persona: ${topExp.components.personaRelevance}, Behaviour: ${topExp.components.behaviour}, Urgency: ${topExp.components.urgency}, Goal: ${topExp.components.goalRelevance}.`
      : 'Dashboard features are ranked by persona relevance, behaviour, urgency, and goals.';
  } else if (/owe|customer|invoice|late|receivable|cash/i.test(qLower)) {
    const invoices = toolHandlers.get_business_invoices();
    const forecast = toolHandlers.get_cashflow_forecast();
    calculations.pendingInvoices = invoices;
    calculations.forecast = {
      firstShortageDate: forecast.firstShortageDate,
      shortageAmountPaise: forecast.shortageAmountPaise
    };

    if (invoices.length === 0) {
      answer = `No unpaid customer invoices are pending on this profile. ${
        forecast.firstShortageDate
          ? `Note: forecast still shows a potential dip on ${forecast.firstShortageDate}.`
          : 'Cash flow looks stable.'
      }`;
    } else {
      const list = invoices.map((i) => `${i.client} (${i.id}: ₹${i.amount.toLocaleString('en-IN')}${i.overdue ? ', overdue' : ''})`).join('; ');
      const total = invoices.reduce((s, i) => s + i.amount, 0);
      const lateNote = forecast.firstShortageDate
        ? ` If customers pay late, projected working capital dips negative on ${forecast.firstShortageDate} by ₹${formatPaiseINR(forecast.shortageAmountPaise)}.`
        : '';
      answer = `Pending invoices total ₹${total.toLocaleString('en-IN')}: ${list}.${lateNote}`;
    }
  } else if (/goal|saving|approval/i.test(qLower)) {
    const goals = toolHandlers.get_savings_goals();
    const pendingApps = toolHandlers.get_pending_approvals();
    const bal = toolHandlers.get_balance();
    calculations.goals = goals;
    calculations.pendingApprovals = pendingApps;

    if (goals.length > 0) {
      const g = goals[0];
      answer = `Balance is ${bal.formatted}. Primary goal "${g.title}" is ₹${g.saved} / ₹${g.target} (${Math.round((g.saved / g.target) * 100)}%).`;
    } else if (pendingApps.length > 0) {
      answer = `There are ${pendingApps.length} pending approval request(s) awaiting review.`;
    } else {
      answer = `Current balance is ${bal.formatted}. Ask about affordability, overspending, upcoming bills, forecast, or why features are ranked.`;
    }
  } else {
    const bal = toolHandlers.get_balance();
    const dash = toolHandlers.get_ranking_explanations();
    const forecast = toolHandlers.get_cashflow_forecast();
    calculations.balance = bal;
    answer = `Balance: ${bal.formatted}. Top prioritized module: ${dash.rankedModuleIds[0] || 'scan_pay'}. ${
      forecast.firstShortageDate
        ? `Forecast alert: potential shortage on ${forecast.firstShortageDate} (₹${formatPaiseINR(forecast.shortageAmountPaise)}).`
        : 'Projected 30-day cash flow remains positive.'
    }`;
  }

  return {
    answer,
    toolsUsed: [...new Set(toolsUsed)],
    calculations,
    disclaimer,
    mode: 'deterministic_tools'
  };
}

/**
 * Optional LLM orchestration wrapper (only used when process.env.OPENAI_API_KEY is explicitly set).
 * Always executes deterministic tools first and grounds the response strictly in verified numbers.
 */
export async function answerFinancialQuestion(params) {
  const deterministicResult = runAssistantTools(params);
  const apiKey = typeof process !== 'undefined' ? process.env?.OPENAI_API_KEY : null;

  if (!apiKey) {
    return deterministicResult;
  }

  // Optional structured explanation via OpenAI Chat Completions if key is configured on backend
  try {
    const res = await fetch('https://api.openai.com/v1/chat/completions', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${apiKey}`
      },
      body: JSON.stringify({
        model: 'gpt-4o-mini',
        temperature: 0.2,
        messages: [
          {
            role: 'system',
            content:
              'You are FinOS Financial Assistant. Rephrase the verified deterministic calculation concisely in 1-2 sentences. Never invent or alter any numbers.'
          },
          {
            role: 'user',
            content: JSON.stringify({
              question: params.question,
              verifiedAnswer: deterministicResult.answer,
              toolsUsed: deterministicResult.toolsUsed
            })
          }
        ]
      })
    });
    if (res.ok) {
      const json = await res.json();
      const text = json?.choices?.[0]?.message?.content?.trim();
      if (text) {
        return {
          ...deterministicResult,
          answer: text,
          mode: 'llm_orchestrated_tools'
        };
      }
    }
  } catch (_err) {
    // Graceful deterministic fallback
  }

  return deterministicResult;
}
