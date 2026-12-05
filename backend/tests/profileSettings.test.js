import test from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import { createApp } from '../src/app.js';
import { getDemoToken, authHeaders } from './_authHelper.js';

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

test('Age group & controlMode are immutable; Below 18 locks parental controls and Above 18 allows family & goals', async () => {
  const srv = await startTestServer();

  try {
    const tokStudent = await getDemoToken(srv.baseUrl, 'student_hostel');
    const tokTeen = await getDemoToken(srv.baseUrl, 'teenager');

    // 1. Verify route alias resolution for student & teen
    const aliasRes = await fetch(`${srv.baseUrl}/profiles/student`, { headers: authHeaders(tokStudent) });
    assert.equal(aliasRes.status, 200);
    const aliasBody = await aliasRes.json();
    assert.equal(aliasBody.profile.profileId, 'student_hostel');
    assert.equal(aliasBody.profile.identity.ageGroup, 'above_18');

    const teenRes = await fetch(`${srv.baseUrl}/profiles/teen`, { headers: authHeaders(tokTeen) });
    assert.equal(teenRes.status, 200);
    const teenBody = await teenRes.json();
    assert.equal(teenBody.profile.profileId, 'teenager');
    assert.equal(teenBody.profile.identity.ageGroup, 'below_18');
    assert.equal(teenBody.profile.identity.controlMode, 'parental_controlled');

    // 2. Teenager (Below 18) CANNOT change controlMode/ageGroup to above_18 / own_controlled
    const escapeAttempt = await fetch(`${srv.baseUrl}/profiles/teen/settings`, {
      method: 'PATCH',
      headers: authHeaders(tokTeen, { 'Content-Type': 'application/json' }),
      body: JSON.stringify({ controlMode: 'own_controlled' })
    });
    assert.equal(escapeAttempt.status, 403);

    const ageGroupAttempt = await fetch(`${srv.baseUrl}/profiles/teen/settings`, {
      method: 'PATCH',
      headers: authHeaders(tokTeen, { 'Content-Type': 'application/json' }),
      body: JSON.stringify({ ageGroup: 'above_18' })
    });
    assert.equal(ageGroupAttempt.status, 403);

    // Teenager (Below 18) CANNOT raise guardian approvalThreshold or add adult family members
    const limitAttempt = await fetch(`${srv.baseUrl}/profiles/teen/settings`, {
      method: 'PATCH',
      headers: authHeaders(tokTeen, { 'Content-Type': 'application/json' }),
      body: JSON.stringify({ approvalThreshold: 25000 })
    });
    assert.equal(limitAttempt.status, 403);

    const familyAttempt = await fetch(`${srv.baseUrl}/profiles/teen/settings`, {
      method: 'PATCH',
      headers: authHeaders(tokTeen, { 'Content-Type': 'application/json' }),
      body: JSON.stringify({
        familyMembers: [
          {
            id: 'fam-blocked',
            name: 'Blocked Member',
            relationship: 'spouse',
            ageGroup: 'above_18',
            monthlyAllowance: 0
          }
        ]
      })
    });
    assert.equal(familyAttempt.status, 403);

    // Preflight over Rs 500 threshold still requires parental approval for teenager
    const preflightBlockedRes = await fetch(`${srv.baseUrl}/payments/assess`, {
      method: 'POST',
      headers: authHeaders(tokTeen, { 'Content-Type': 'application/json' }),
      body: JSON.stringify({
        profileId: 'teen',
        amountPaise: 75000,
        merchant: { name: 'Campus Cafe', upiId: 'cafe@mock', category: 'Food' }
      })
    });
    assert.equal(preflightBlockedRes.status, 200);
    const preflightBlocked = await preflightBlockedRes.json();
    assert.equal(preflightBlocked.requiresApproval, true);
    assert.equal(preflightBlocked.allowedToProceed, false);

    // 3. Above 18 (Own Controlled) profile ALSO cannot switch down to parental_controlled
    const downgradeAttempt = await fetch(`${srv.baseUrl}/profiles/student/settings`, {
      method: 'PATCH',
      headers: authHeaders(tokStudent, { 'Content-Type': 'application/json' }),
      body: JSON.stringify({ controlMode: 'parental_controlled' })
    });
    assert.equal(downgradeAttempt.status, 403);

    // 4. Above 18 (Own Controlled) user can customize identity, family members, goals & pinned features
    const over18Res = await fetch(`${srv.baseUrl}/profiles/student/settings`, {
      method: 'PATCH',
      headers: authHeaders(tokStudent, { 'Content-Type': 'application/json' }),
      body: JSON.stringify({
        displayName: 'Arjun (Own Controlled)',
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

    // Preflight for Rs 750 proceeds without parental approval for Own Controlled account
    const preflightAllowedRes = await fetch(`${srv.baseUrl}/payments/assess`, {
      method: 'POST',
      headers: authHeaders(tokStudent, { 'Content-Type': 'application/json' }),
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
