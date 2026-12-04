import test from 'node:test';
import assert from 'node:assert/strict';
import {
  InMemoryDemoRepository,
  InMemoryEventRepository
} from '../src/repositories/demoDataRepository.js';
import { DemoFinancialProvider } from '../src/providers/demoFinancialProvider.js';
import { evaluateProfileDashboard } from '../src/domain/contextService.js';

test('Student A (Hostel) vs Student B (Day Scholar) receive different rankings on the same persona', async () => {
  const repo = new InMemoryDemoRepository();
  const eventsRepo = new InMemoryEventRepository(repo);
  const provider = new DemoFinancialProvider(repo, eventsRepo);

  const hostelBundle = await provider.getProfileAndData('student_hostel');
  const dayBundle = await provider.getProfileAndData('student_dayscholar');

  assert.equal(hostelBundle.profile.identity.persona, 'student');
  assert.equal(dayBundle.profile.identity.persona, 'student');

  const hostelDash = evaluateProfileDashboard(hostelBundle);
  const dayDash = evaluateProfileDashboard(dayBundle);

  // Hostel student prioritizes food_budget and split_bills over travel_pass
  const hostelTopModule = hostelDash.rankedModuleIds[0];
  assert.ok(
    hostelTopModule === 'food_budget' || hostelTopModule === 'split_bills',
    `Expected hostel top module to be food_budget or split_bills, got ${hostelTopModule}`
  );
  assert.ok(
    hostelDash.rankedModuleIds.indexOf('food_budget') <
      hostelDash.rankedModuleIds.indexOf('travel_pass')
  );

  // Day scholar prioritizes travel_pass above food_budget and split_bills
  assert.equal(dayDash.rankedModuleIds[0], 'travel_pass');
  assert.ok(
    dayDash.relevanceScores.travel_pass > hostelDash.relevanceScores.travel_pass
  );
  assert.ok(
    hostelDash.rankingExplanations.food_budget.reason.length > 10
  );
});

test('Cold-start profile with zero events and zero transactions falls back to persona defaults', async () => {
  const repo = new InMemoryDemoRepository();
  const profile = await repo.getProfileById('teenager');
  profile.intent = { goals: [], priorities: [], pinnedFeatures: [], dismissedFeatures: [] };

  const dash = evaluateProfileDashboard({
    profile,
    financialSnapshot: {
      balancePaise: 100000,
      transactions: [],
      modules: profile.financialSnapshot.modules
    },
    events: []
  });

  assert.ok(dash.rankedModuleIds.length === 3);
  assert.ok(dash.rankedQuickActionIds.includes('scan_pay'));
  const exp = dash.rankingExplanations.spending_limit;
  assert.equal(exp.components.behaviour, 42.5); // 85 * 0.5 cold-start baseline
  assert.match(exp.reason, /cold start/i);
});

test('User preference overrides (pin and dismiss) alter ranking deterministically', async () => {
  const repo = new InMemoryDemoRepository();
  const eventsRepo = new InMemoryEventRepository(repo);
  const provider = new DemoFinancialProvider(repo, eventsRepo);

  await repo.updatePreferences('student_hostel', {
    pinnedFeatures: ['travel_pass'],
    dismissedFeatures: ['split_bills']
  });

  const bundle = await provider.getProfileAndData('student_hostel');
  const dash = evaluateProfileDashboard(bundle);

  assert.equal(dash.rankedModuleIds[0], 'travel_pass');
  assert.equal(dash.rankedModuleIds[dash.rankedModuleIds.length - 1], 'split_bills');
  assert.match(dash.rankingExplanations.travel_pass.reason, /pinned/i);
  assert.match(dash.rankingExplanations.split_bills.reason, /dismissed/i);
});

test('Stability hysteresis avoids reordering when score delta is under 3 points', async () => {
  const repo = new InMemoryDemoRepository();
  const eventsRepo = new InMemoryEventRepository(repo);
  const provider = new DemoFinancialProvider(repo, eventsRepo);
  const bundle = await provider.getProfileAndData('teenager');

  // Force previousOrder with savings_goals ahead of spending_limit
  const dash = evaluateProfileDashboard({
    ...bundle,
    previousOrder: ['scan_pay', 'security_controls', 'savings_goals', 'spending_limit', 'parental_approvals']
  });

  const sIdx = dash.rankedFeatures.findIndex((f) => f.featureId === 'savings_goals');
  const lIdx = dash.rankedFeatures.findIndex((f) => f.featureId === 'spending_limit');
  const scoreDiff = Math.abs(
    dash.rankedFeatures[sIdx].score - dash.rankedFeatures[lIdx].score
  );
  if (scoreDiff < 3) {
    assert.ok(sIdx < lIdx, 'Expected previous relative order to hold when score diff < 3');
  }
});

test('Recording new behaviour events dynamically changes feature rankings', async () => {
  const repo = new InMemoryDemoRepository();
  const eventsRepo = new InMemoryEventRepository(repo);
  const provider = new DemoFinancialProvider(repo, eventsRepo);

  // Start with Student A (hostel) where travel_pass ranks below food_budget
  const beforeBundle = await provider.getProfileAndData('student_hostel');
  const beforeDash = evaluateProfileDashboard(beforeBundle);
  const beforeTravelScore = beforeDash.relevanceScores.travel_pass;

  // Record multiple travel usage events and priority change
  const now = Date.now();
  for (let i = 0; i < 3; i++) {
    await eventsRepo.appendEvent({
      eventId: `dyn_travel_${i}`,
      profileId: 'student_hostel',
      eventType: 'feature_opened',
      featureId: 'travel_pass',
      timestamp: new Date(now - i * 60_000).toISOString(),
      metadata: { source: 'test' }
    });
  }
  await repo.updatePreferences('student_hostel', {
    priorities: ['travel', 'commute_efficiency']
  });

  const afterBundle = await provider.getProfileAndData('student_hostel');
  const afterDash = evaluateProfileDashboard(afterBundle);
  const afterTravelScore = afterDash.relevanceScores.travel_pass;

  assert.ok(
    afterTravelScore > beforeTravelScore,
    `Expected travel_pass score to increase after behaviour + priority shift (${beforeTravelScore} -> ${afterTravelScore})`
  );
});
