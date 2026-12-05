import test from 'node:test';
import assert from 'node:assert/strict';
import { toPaise } from '../src/domain/money.js';
import { buildWeeklyCategoryView, normalizeTransaction } from '../src/domain/transactionService.js';
import {
  buildWeeklyQuantileBands,
  forecastWeeklySeriesQuantiles
} from '../src/domain/forecastEngine.js';

function createPrng(seed = 42) {
  let s = seed >>> 0;
  return () => {
    s = (1664525 * s + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

function generateSyntheticLedgerHistory({ totalWeeks = 32, seed = 1337 } = {}) {
  const rand = createPrng(seed);
  const startUtc = Date.parse('2026-01-05T09:00:00Z'); // Monday
  const txns = [];
  let seq = 1;

  for (let w = 0; w < totalWeeks; w++) {
    const weekBaseMs = startUtc + w * 7 * 86_400_000;
    const cyclePos = w % 4;

    // 4-week salary/allowance credit cycle
    if (cyclePos === 0) {
      txns.push(
        normalizeTransaction(
          {
            txnId: `EVAL-CR-${seq++}`,
            type: 'credit',
            status: 'successful',
            amountPaise: toPaise(25000 + Math.round((rand() - 0.5) * 1500)),
            category: 'Salary',
            entityId: 'personal',
            timestamp: new Date(weekBaseMs + 3600_000).toISOString(),
            merchant: { name: 'Acme Payroll', upiId: 'payroll@mockbank' }
          },
          { profileId: 'professional' }
        )
      );
    }

    // Seasonal Food pattern (~₹1,200 base + week-in-month ripple + noise)
    const foodRupees = Math.max(
      400,
      Math.round(1150 + cyclePos * 140 + (rand() - 0.5) * 320)
    );
    txns.push(
      normalizeTransaction(
        {
          txnId: `EVAL-FD-${seq++}`,
          type: 'debit',
          status: 'successful',
          amountPaise: toPaise(foodRupees),
          category: 'Food',
          entityId: 'personal',
          timestamp: new Date(weekBaseMs + 2 * 86_400_000).toISOString(),
          merchant: { name: 'Campus Cafeteria Mock', upiId: 'cafeteria@mockupi' }
        },
        { profileId: 'professional' }
      )
    );

    // Seasonal Travel pattern (~₹800 base + noise)
    const travelRupees = Math.max(
      250,
      Math.round(780 + (cyclePos === 2 ? 250 : 0) + (rand() - 0.5) * 240)
    );
    txns.push(
      normalizeTransaction(
        {
          txnId: `EVAL-TR-${seq++}`,
          type: 'debit',
          status: 'successful',
          amountPaise: toPaise(travelRupees),
          category: 'Travel',
          entityId: 'personal',
          timestamp: new Date(weekBaseMs + 4 * 86_400_000).toISOString(),
          merchant: { name: 'Metro Transit Card', upiId: 'metro@mock' }
        },
        { profileId: 'professional' }
      )
    );
  }

  return txns;
}

function evaluateWalkForwardSeries(series, { warmupWeeks = 12, seasonalPeriod = 4, nonNegative = true }) {
  let absErrSum = 0;
  let cov50 = 0;
  let cov80 = 0;
  let cov95TwoSided = 0;
  let cov95Upper = 0;
  let count = 0;

  // In-sample naive seasonal scale denominator across the full evaluation series
  let scaleErrSum = 0;
  let scaleCount = 0;
  for (let i = seasonalPeriod; i < series.length; i++) {
    scaleErrSum += Math.abs(series[i] - series[i - seasonalPeriod]);
    scaleCount += 1;
  }
  const naiveScale = scaleCount > 0 ? Math.max(1, scaleErrSum / scaleCount) : 1;

  for (let origin = warmupWeeks; origin < series.length; origin++) {
    // Strictly train ONLY on past data strictly before target week `origin`
    const trainSlice = series.slice(0, origin);
    const pred = forecastWeeklySeriesQuantiles(trainSlice, {
      horizonWeeks: 1,
      seasonalPeriod,
      nonNegative
    }).horizon[0];

    const actual = series[origin];
    absErrSum += Math.abs(actual - pred.p50Paise);
    if (actual >= pred.p25Paise && actual <= pred.p75Paise) cov50 += 1;
    if (actual >= pred.p10Paise && actual <= pred.p90Paise) cov80 += 1;
    if (actual >= pred.p025Paise && actual <= pred.p975Paise) cov95TwoSided += 1;
    if (actual <= pred.p95Paise) cov95Upper += 1;
    count += 1;
  }

  return {
    predictions: count,
    mase: Number(((absErrSum / Math.max(1, count)) / naiveScale).toFixed(3)),
    coverage50: Number((cov50 / Math.max(1, count)).toFixed(3)),
    coverage80: Number((cov80 / Math.max(1, count)).toFixed(3)),
    coverage95: Number((cov95TwoSided / Math.max(1, count)).toFixed(3)),
    upperP95Containment: Number((cov95Upper / Math.max(1, count)).toFixed(3))
  };
}

test('Walk-forward forecast evaluation reports MASE and empirical 50/80/95 coverage without leakage', () => {
  const txns = generateSyntheticLedgerHistory({ totalWeeks: 36, seed: 2026 });
  const fullView = buildWeeklyCategoryView(txns, {});
  assert.equal(fullView.weeks.length, 36);

  const foodSeries = fullView.weeks.map((w) => w.byCategoryPaise.Food || 0);
  const travelSeries = fullView.weeks.map((w) => w.byCategoryPaise.Travel || 0);
  const netCashSeries = fullView.weeks.map((w) => w.netCashPaise || 0);

  const foodReport = evaluateWalkForwardSeries(foodSeries, {
    warmupWeeks: 12,
    seasonalPeriod: 4,
    nonNegative: true
  });
  const travelReport = evaluateWalkForwardSeries(travelSeries, {
    warmupWeeks: 12,
    seasonalPeriod: 4,
    nonNegative: true
  });
  const netCashReport = evaluateWalkForwardSeries(netCashSeries, {
    warmupWeeks: 12,
    seasonalPeriod: 4,
    nonNegative: false
  });

  console.log('[Walk-Forward Eval Report]', {
    Food: foodReport,
    Travel: travelReport,
    NetCash: netCashReport
  });

  for (const [name, rep] of [
    ['Food', foodReport],
    ['Travel', travelReport],
    ['NetCash', netCashReport]
  ]) {
    assert.ok(rep.predictions >= 20, `${name}: expected >=20 walk-forward steps`);
    assert.ok(Number.isFinite(rep.mase) && rep.mase < 1.5, `${name}: MASE=${rep.mase} should be < 1.5`);
    assert.ok(rep.coverage50 <= rep.coverage80, `${name}: cov50 <= cov80`);
    assert.ok(rep.coverage80 <= rep.coverage95, `${name}: cov80 <= cov95`);
    assert.ok(rep.coverage50 >= 0.3, `${name}: empirical 50% coverage too low (${rep.coverage50})`);
    assert.ok(rep.coverage80 >= 0.6, `${name}: empirical 80% coverage too low (${rep.coverage80})`);
    assert.ok(rep.coverage95 >= 0.8, `${name}: empirical 95% coverage too low (${rep.coverage95})`);
  }

  // Zero-leakage test: corrupting future weeks after cutoff must NOT change cutoff predictions
  const cutoffWeekIdx = 15;
  const cutoffIso = `${fullView.weeks[cutoffWeekIdx].weekStart}T23:59:59.999Z`;
  const leakedTxns = txns.map((t) =>
    t.timestamp > cutoffIso ? { ...t, amountPaise: toPaise(999999) } : t
  );

  const pastCleanView = buildWeeklyCategoryView(txns, {}, { cutoffIso });
  const pastLeakedCheckView = buildWeeklyCategoryView(leakedTxns, {}, { cutoffIso });

  const cleanBands = buildWeeklyQuantileBands({
    weeklyView: pastCleanView,
    startingBalancePaise: toPaise(20000),
    safetyBufferPaise: toPaise(5000),
    horizonWeeks: 4
  });
  const leakedBands = buildWeeklyQuantileBands({
    weeklyView: pastLeakedCheckView,
    startingBalancePaise: toPaise(20000),
    safetyBufferPaise: toPaise(5000),
    horizonWeeks: 4
  });

  assert.deepEqual(cleanBands.categoryBands.Food.horizonWeeks[0], leakedBands.categoryBands.Food.horizonWeeks[0]);
  assert.deepEqual(cleanBands.netCashBands[0], leakedBands.netCashBands[0]);
});
