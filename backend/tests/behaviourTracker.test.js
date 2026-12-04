import test from 'node:test';
import assert from 'node:assert/strict';
import {
  evaluateEventForIngestion,
  sanitizeMetadata
} from '../src/domain/behaviourTracker.js';

test('Sanitizer strips sensitive PIN, OTP, and credential keys', () => {
  const cleaned = sanitizeMetadata({
    category: 'Food',
    upiPin: '1234',
    otp: '998877',
    password: 'secret',
    amount: 250
  });

  assert.equal(cleaned.category, 'Food');
  assert.equal(cleaned.amount, 250);
  assert.equal('upiPin' in cleaned, false);
  assert.equal('otp' in cleaned, false);
  assert.equal('password' in cleaned, false);
});

test('Duplicate eventId and rapid repeat clicks within dedupe window are rejected', () => {
  const t0 = new Date('2026-12-04T12:00:00.000Z').toISOString();
  const existing = [
    {
      eventId: 'ev_1',
      profileId: 'student_hostel',
      eventType: 'feature_opened',
      featureId: 'food_budget',
      timestamp: t0,
      metadata: {}
    }
  ];

  // Exact eventId duplicate
  const dupId = evaluateEventForIngestion(
    {
      eventId: 'ev_1',
      profileId: 'student_hostel',
      eventType: 'feature_opened',
      featureId: 'food_budget',
      timestamp: t0
    },
    existing
  );
  assert.equal(dupId.accepted, false);
  assert.equal(dupId.duplicate, true);

  // Rapid repeat click 5 seconds later
  const t5s = new Date('2026-12-04T12:00:05.000Z').toISOString();
  const rapidRepeat = evaluateEventForIngestion(
    {
      eventId: 'ev_2',
      profileId: 'student_hostel',
      eventType: 'feature_opened',
      featureId: 'food_budget',
      timestamp: t5s
    },
    existing
  );
  assert.equal(rapidRepeat.accepted, false);
  assert.equal(rapidRepeat.reason, 'rapid_repeat_suppressed');

  // Event after dedupe window succeeds
  const t30s = new Date('2026-12-04T12:00:30.000Z').toISOString();
  const validNext = evaluateEventForIngestion(
    {
      eventId: 'ev_3',
      profileId: 'student_hostel',
      eventType: 'feature_opened',
      featureId: 'food_budget',
      timestamp: t30s
    },
    existing
  );
  assert.equal(validNext.accepted, true);
});
