// Statistical Anomaly Detection Engine (Pure JS — Zero Express/LLM Imports)
// Distinguishes unusual_activity from suspected_fraud and confirmed_fraud.
// Reads the shared weekly quantile bands (P95 threshold) from forecastEngine when available.

import { formatPaiseINR, toPaise } from './money.js';
import { getIsoWeekStart } from './transactionService.js';

function getCompletedDebits(transactions = []) {
  return transactions.filter((t) => {
    const s = t.status || 'successful';
    return (
      t.type === 'debit' &&
      (s === 'successful' || s === 'completed') &&
      t.entityId !== 'internal_transfer' &&
      t.entityType !== 'internal_transfer' &&
      t.category !== 'Savings Goal'
    );
  });
}

function getMedian(nums) {
  if (!nums.length) return 0;
  const sorted = [...nums].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  return sorted.length % 2 === 0 ? Math.round((sorted[mid - 1] + sorted[mid]) / 2) : sorted[mid];
}

function getMeanAndStdDev(nums) {
  if (nums.length < 2) return { mean: nums[0] || 0, stdDev: 0 };
  const mean = nums.reduce((s, n) => s + n, 0) / nums.length;
  const variance = nums.reduce((s, n) => s + (n - mean) ** 2, 0) / nums.length;
  return { mean, stdDev: Math.sqrt(variance) };
}

export function evaluateCandidateTransactionAnomaly({
  transactions = [],
  amountPaise,
  merchant = {},
  category = 'General',
  categoryBands = null,
  now = new Date()
}) {
  // Check shared weekly category P95 quantile band first when multi-week history exists
  const catBand = categoryBands?.[category];
  if (catBand && catBand.sampleWeeks >= 3 && catBand.p95ThresholdPaise > 0) {
    const currentWeekKey = getIsoWeekStart((now instanceof Date ? now : new Date()).toISOString());
    const debits = getCompletedDebits(transactions);
    const currentWeekCatSpendPaise = debits
      .filter((t) => (t.category || 'General') === category && getIsoWeekStart(t.timestamp) === currentWeekKey)
      .reduce((s, t) => s + (typeof t.amountPaise === 'number' ? t.amountPaise : toPaise(t.amount || 0)), 0);
    const projectedWeekSpendPaise = currentWeekCatSpendPaise + amountPaise;

    if (projectedWeekSpendPaise > catBand.p95ThresholdPaise) {
      const ratio = catBand.p50Paise > 0 ? projectedWeekSpendPaise / catBand.p50Paise : 2;
      return {
        isUnusual: true,
        insufficientBaseline: false,
        classification: 'unusual_activity',
        fraudStatus: 'not_fraud_verified',
        disclaimer: 'Statistical spending pattern alert — unusual activity is not proof of fraud.',
        source: 'weekly_p95_band',
        p95ThresholdPaise: catBand.p95ThresholdPaise,
        projectedWeekSpendPaise,
        multiplier: Number(ratio.toFixed(1)),
        reason: `Paying ₹${formatPaiseINR(amountPaise)} puts weekly ${category} spend at ₹${formatPaiseINR(projectedWeekSpendPaise)}, above your P95 band (₹${formatPaiseINR(catBand.p95ThresholdPaise)}).`
      };
    }
  }

  const debits = getCompletedDebits(transactions);
  if (debits.length < 3) {
    return {
      isUnusual: false,
      insufficientBaseline: true,
      classification: 'normal',
      reason: 'Insufficient transaction history (< 3 completed debits) for statistical comparison.'
    };
  }

  const amounts = debits.map((t) =>
    typeof t.amountPaise === 'number' ? t.amountPaise : toPaise(t.amount || 0)
  );
  const medianPaise = getMedian(amounts);
  const { mean, stdDev } = getMeanAndStdDev(amounts);

  const catMatches = debits.filter(
    (t) => String(t.category || '').toLowerCase() === String(category || '').toLowerCase()
  );
  const catMedian = catMatches.length >= 2
    ? getMedian(catMatches.map((t) => (typeof t.amountPaise === 'number' ? t.amountPaise : toPaise(t.amount || 0))))
    : medianPaise;

  const merchantKey = String(merchant?.upiId || merchant?.name || '').toLowerCase();
  const isNewMerchant =
    merchantKey &&
    !debits.some((t) => {
      const mUpi = String(t.merchant?.upiId || '').toLowerCase();
      const mName = String(t.merchant?.name || '').toLowerCase();
      return mUpi === merchantKey || mName === merchantKey;
    });

  const multiplier = medianPaise > 0 ? amountPaise / medianPaise : 0;
  const zScore = stdDev > 0 ? (amountPaise - mean) / stdDev : 0;
  const thresholdPaise = Math.max(medianPaise * 2, Math.round(mean + 1.5 * stdDev));

  if (amountPaise >= thresholdPaise && multiplier >= 1.8) {
    return {
      isUnusual: true,
      insufficientBaseline: false,
      classification: 'unusual_activity',
      fraudStatus: 'not_fraud_verified',
      disclaimer: 'Statistical spending pattern alert — unusual activity is not proof of fraud.',
      multiplier: Number(multiplier.toFixed(1)),
      zScore: Number(zScore.toFixed(2)),
      medianPaise,
      catMedianPaise: catMedian,
      isNewMerchant,
      reason: `This transaction (₹${formatPaiseINR(amountPaise)}) is ${multiplier.toFixed(1)}x your typical spending median (₹${formatPaiseINR(medianPaise)})${isNewMerchant ? ' to a new recipient' : ''}.`
    };
  }

  return {
    isUnusual: false,
    insufficientBaseline: false,
    classification: 'normal',
    medianPaise,
    zScore: Number(zScore.toFixed(2)),
    isNewMerchant,
    reason: 'Amount is consistent with your historical spending baseline.'
  };
}

export function detectTransactionAnomalies({
  transactions = [],
  profileId = 'profile',
  forecast = null,
  categoryBands = null,
  weeklyView = null,
  now = new Date()
}) {
  const nowDate = now instanceof Date ? now : new Date();
  const generatedAt = nowDate.toISOString();
  const debits = getCompletedDebits(transactions);
  const resolvedBands = categoryBands || forecast?.categoryBands || {};

  // Always check shared P95 weekly category bands even across weeks
  const alerts = [];
  const latestWeek =
    weeklyView?.weeks?.[weeklyView.weeks.length - 1] || null;
  const targetWeekKey = latestWeek?.weekStart || getIsoWeekStart(generatedAt);

  for (const [cat, band] of Object.entries(resolvedBands)) {
    const p95Limit = Number(band?.currentWeekP95ThresholdPaise ?? band?.p95ThresholdPaise ?? 0);
    if (!band || p95Limit <= 0 || (band.sampleWeeks || 0) < 3) continue;
    const weekSpendPaise =
      typeof band.currentWeekActualPaise === 'number' && band.currentWeekActualPaise > 0
        ? band.currentWeekActualPaise
        : debits
            .filter((t) => (t.category || 'General') === cat && getIsoWeekStart(t.timestamp) === targetWeekKey)
            .reduce((s, t) => s + (typeof t.amountPaise === 'number' ? t.amountPaise : toPaise(t.amount || 0)), 0);

    if (weekSpendPaise > p95Limit) {
      const ratio = (weekSpendPaise / p95Limit).toFixed(2);
      alerts.push({
        id: `anom_p95_${profileId}_${cat.toLowerCase().replace(/[^a-z0-9]/g, '_')}_${targetWeekKey}`,
        category: cat,
        weekStart: targetWeekKey,
        classification: 'unusual_activity',
        severity: 'warning',
        title: `Weekly ${cat} spend exceeded P95 band`,
        message: `${cat} spend this week (₹${formatPaiseINR(weekSpendPaise)}) crossed your P95 upper forecast band (₹${formatPaiseINR(p95Limit)}).`,
        disclaimer: 'Unusual activity alert only — distinct from suspected or confirmed fraud.',
        metric: `${ratio}x P95`,
        supportingData: {
          category: cat,
          weekStart: targetWeekKey,
          weekSpendPaise,
          p50BandPaise: band.p50Paise,
          p90BandPaise: band.p90Paise,
          p95ThresholdPaise: p95Limit,
          source: 'forecast_quantile_band'
        },
        generatedAt
      });
    }
  }

  if (debits.length < 3 && alerts.length === 0) {
    return {
      insufficientHistory: true,
      disclaimer: 'At least 3 completed transactions are required for statistical anomaly detection.',
      alerts: []
    };
  }

  const amounts = debits.map((t) =>
    typeof t.amountPaise === 'number' ? t.amountPaise : toPaise(t.amount || 0)
  );
  const medianPaise = getMedian(amounts);
  const { mean, stdDev } = getMeanAndStdDev(amounts);

  // 1. Large amount outliers (>= 2.0x median or mean + 1.6*stdDev)
  const outlierLimit = Math.max(medianPaise * 2, Math.round(mean + 1.6 * stdDev));
  debits.forEach((txn, idx) => {
    const p = amounts[idx];
    if (p >= outlierLimit && medianPaise > 0) {
      const ratio = (p / medianPaise).toFixed(1);
      alerts.push({
        id: `anom_amt_${txn.txnId}`,
        txnId: txn.txnId,
        classification: 'unusual_activity',
        severity: 'warning',
        title: `Unusually large ${txn.category || 'UPI'} payment`,
        message: `₹${formatPaiseINR(p)} to ${txn.merchant?.name || 'recipient'} is ${ratio}x your median transaction of ₹${formatPaiseINR(medianPaise)}.`,
        disclaimer: 'Unusual activity alert only — distinct from suspected or confirmed fraud.',
        metric: `${ratio}x median`,
        supportingData: { amountPaise: p, medianPaise, meanPaise: Math.round(mean) },
        generatedAt
      });
    }
  });

  // 2. Repeated similar transactions (same merchant & same amount appearing >= 2 times)
  const seenPairs = new Map();
  for (const txn of debits) {
    const p = typeof txn.amountPaise === 'number' ? txn.amountPaise : toPaise(txn.amount || 0);
    const mKey = `${String(txn.merchant?.upiId || txn.merchant?.name || '').toLowerCase()}::${p}`;
    if (!seenPairs.has(mKey)) {
      seenPairs.set(mKey, []);
    }
    seenPairs.get(mKey).push(txn);
  }

  for (const [key, list] of seenPairs.entries()) {
    if (list.length >= 2) {
      const sample = list[0];
      const p = typeof sample.amountPaise === 'number' ? sample.amountPaise : toPaise(sample.amount || 0);
      alerts.push({
        id: `anom_repeat_${profileId}_${key.replace(/[^a-z0-9]/gi, '_')}`,
        txnId: sample.txnId,
        classification: 'unusual_activity',
        severity: 'info',
        title: 'Repeated similar transaction',
        message: `${list.length} payments of ₹${formatPaiseINR(p)} to ${sample.merchant?.name || 'same recipient'} detected.`,
        disclaimer: 'Unusual activity alert only — verify if intentional.',
        metric: `${list.length}x repeat`,
        supportingData: { count: list.length, amountPaise: p },
        generatedAt
      });
    }
  }

  // 3. Payment frequency check (>= 6 debits in recorded session)
  if (debits.length >= 6) {
    alerts.push({
      id: `anom_freq_${profileId}`,
      classification: 'unusual_activity',
      severity: 'info',
      title: 'Elevated transaction frequency',
      message: `${debits.length} completed debit transactions recorded in the current history window.`,
      disclaimer: 'Frequency observation only — not suspected fraud.',
      metric: `${debits.length} txns`,
      supportingData: { count: debits.length },
      generatedAt
    });
  }

  return {
    insufficientHistory: false,
    disclaimer: 'Statistical unusual-activity alerts are not production fraud verdicts.',
    alerts
  };
}
