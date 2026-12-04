import test from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import { createApp } from '../src/app.js';

async function startTestServer() {
  const { app } = createApp();
  const server = http.createServer(app);
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  const { port } = server.address();
  return {
    baseUrl: `http://127.0.0.1:${port}/api/v1`,
    close: () => new Promise((resolve) => server.close(resolve))
  };
}

test('Profile settings manage Below 18 (Parental Controlled) vs Above 18 (Own Controlled)', async () => {
  const srv = await startTestServer();

  try {
    // Verify route alias resolution for student
    const aliasRes = await fetch(`${srv.baseUrl}/profiles/student`);
    assert.equal(aliasRes.status, 200);
    const aliasBody = await aliasRes.json();
    assert.equal(aliasBody.profile.profileId, 'student_hostel');

    // Switch student profile to Below 18 (Parental Controlled) with Rs 500 guardrail
    const under18Res = await fetch(`${srv.baseUrl}/profiles/student/settings`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        controlMode: 'parental_controlled',
        approvalThreshold: 500,
        familyMembers: [
          {
            id: 'fam-ignored',
            name: 'Should Not Persist Under 18',
            relationship: 'spouse',
            ageGroup: 'above_18',
            monthlyAllowance: 0
          }
        ]
      })
    });
    assert.equal(under18Res.status, 200);
    const under18Body = await under18Res.json();
    assert.equal(under18Body.profile.identity.ageGroup, 'below_18');
    assert.equal(under18Body.profile.identity.controlMode, 'parental_controlled');
    assert.equal(under18Body.profile.financialSnapshot.modules.spendingLimit.approvalThreshold, 500);
    assert.equal(under18Body.profile.familyMembers.length, 0);

    // Preflight over Rs 500 threshold now requires parental approval
    const preflightBlockedRes = await fetch(`${srv.baseUrl}/payments/assess`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        profileId: 'student',
        amountPaise: 75000,
        merchant: { name: 'Campus Cafe', upiId: 'cafe@mock', category: 'Food' }
      })
    });
    assert.equal(preflightBlockedRes.status, 200);
    const preflightBlocked = await preflightBlockedRes.json();
    assert.equal(preflightBlocked.requiresApproval, true);
    assert.equal(preflightBlocked.allowedToProceed, false);

    // Switch to Above 18 (Own Controlled) with family members, custom goals, and pinned features
    const over18Res = await fetch(`${srv.baseUrl}/profiles/student/settings`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        displayName: 'Arjun (Own Controlled)',
        controlMode: 'own_controlled',
        occupation: 'Software Intern & Freelancer',
        familyMembers: [
          {
            id: 'fam-spouse',
            name: 'Meera',
            relationship: 'spouse',
            ageGroup: 'above_18',
            monthlyAllowance: 8000
          },
          {
            id: 'fam-child',
            name: 'Kavin',
            relationship: 'child',
            ageGroup: 'below_18',
            monthlyAllowance: 1500
          }
        ],
        goals: [
          {
            key: 'goal-emergency',
            title: 'Family Emergency Reserve',
            targetAmount: 100000,
            priority: 'high'
          }
        ],
        priorities: ['Family Security', 'Savings'],
        pinnedFeatures: ['qa-split', 'mod-savings']
      })
    });
    assert.equal(over18Res.status, 200);
    const over18Body = await over18Res.json();
    assert.equal(over18Body.profile.displayName, 'Arjun (Own Controlled)');
    assert.equal(over18Body.profile.identity.ageGroup, 'above_18');
    assert.equal(over18Body.profile.identity.controlMode, 'own_controlled');
    assert.equal(over18Body.profile.familyMembers.length, 2);
    assert.equal(over18Body.profile.familyMembers[0].relationship, 'spouse');
    assert.equal(over18Body.profile.intent.goals[0].title, 'Family Emergency Reserve');
    assert.ok(over18Body.profile.intent.pinnedFeatures.includes('qa-split'));

    // Preflight for Rs 750 no longer requires parental approval once Own Controlled
    const preflightAllowedRes = await fetch(`${srv.baseUrl}/payments/assess`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        profileId: 'student',
        amountPaise: 75000,
        merchant: { name: 'Campus Cafe', upiId: 'cafe@mock', category: 'Food' }
      })
    });
    assert.equal(preflightAllowedRes.status, 200);
    const preflightAllowed = await preflightAllowedRes.json();
    assert.equal(preflightAllowed.requiresApproval, false);
    assert.equal(preflightAllowed.allowedToProceed, true);
  } finally {
    await srv.close();
  }
});
