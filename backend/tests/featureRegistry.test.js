import test from 'node:test';
import assert from 'node:assert/strict';
import {
  FEATURE_REGISTRY,
  getFeatureById,
  isFeatureEligible,
  isFeatureAuthorized
} from '../src/domain/featureRegistry.js';
import { InMemoryDemoRepository } from '../src/repositories/demoDataRepository.js';
import { evaluateProfileDashboard } from '../src/domain/contextService.js';

test('Mandatory payment and security controls remain accessible across all profiles', async () => {
  const repo = new InMemoryDemoRepository();
  const profiles = await repo.listProfiles();

  for (const summary of profiles) {
    const profile = await repo.getProfileById(summary.profileId);
    const dash = evaluateProfileDashboard({
      profile,
      financialSnapshot: profile.financialSnapshot,
      events: []
    });

    assert.ok(dash.mandatoryFeatures.includes('scan_pay'));
    assert.ok(dash.mandatoryFeatures.includes('security_controls'));
    assert.ok(dash.rankedQuickActionIds.includes('scan_pay'));
  }
});

test('Feature eligibility separates visibility from authorization permissions', async () => {
  const repo = new InMemoryDemoRepository();
  const student = await repo.getProfileById('student_hostel');

  // Strip split permission while keeping split financial data
  student.permissions = student.permissions.filter((p) => p !== 'student:settle_split');

  const splitFeature = getFeatureById('split_bills');
  assert.equal(isFeatureAuthorized(splitFeature, student), false);

  const check = isFeatureEligible(splitFeature, student, student.financialSnapshot);
  assert.equal(check.eligible, false);
  assert.match(check.reason, /permission/i);
});

test('Features from another persona are never eligible', async () => {
  const repo = new InMemoryDemoRepository();
  const teen = await repo.getProfileById('teenager');
  const cashFlow = FEATURE_REGISTRY.find((f) => f.id === 'cash_flow_prediction');

  const check = isFeatureEligible(cashFlow, teen, teen.financialSnapshot);
  assert.equal(check.eligible, false);
});
