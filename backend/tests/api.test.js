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

test('Versioned REST API endpoints work end-to-end with validation', async () => {
  const srv = await startTestServer();

  try {
    // Health
    const healthRes = await fetch(`${srv.baseUrl}/health`);
    assert.equal(healthRes.status, 200);
    const health = await healthRes.json();
    assert.equal(health.status, 'ok');
    assert.equal(health.demoOnly, true);

    const tokHostel = await getDemoToken(srv.baseUrl, 'student_hostel');
    const tokDay = await getDemoToken(srv.baseUrl, 'student_dayscholar');

    // Profiles
    const profilesRes = await fetch(`${srv.baseUrl}/profiles`, { headers: authHeaders(tokHostel) });
    assert.equal(profilesRes.status, 200);
    const profilesBody = await profilesRes.json();
    assert.ok(profilesBody.profiles.some((p) => p.profileId === 'student_hostel'));

    // Dashboard for Student A & B
    const dashARes = await fetch(`${srv.baseUrl}/context/student_hostel/dashboard`, { headers: authHeaders(tokHostel) });
    assert.equal(dashARes.status, 200);
    const dashA = await dashARes.json();
    assert.equal(dashA.demoOnly, true);
    assert.ok(Array.isArray(dashA.rankedQuickActionIds));
    assert.ok(Array.isArray(dashA.rankedModuleIds));

    // Explanation endpoint
    const expRes = await fetch(`${srv.baseUrl}/context/student_dayscholar/explanation`, { headers: authHeaders(tokDay) });
    assert.equal(expRes.status, 200);
    const expBody = await expRes.json();
    assert.equal(expBody.rankedFeatures[0].featureId, 'travel_pass');

    // Event ingestion + deduplication
    const evRes = await fetch(`${srv.baseUrl}/events`, {
      method: 'POST',
      headers: authHeaders(tokHostel, { 'Content-Type': 'application/json' }),
      body: JSON.stringify({
        eventId: 'api_test_ev_1',
        profileId: 'student_hostel',
        eventType: 'payment_completed',
        featureId: 'food_budget',
        metadata: { category: 'Food', amount: 180, upiPin: '1234' }
      })
    });
    assert.equal(evRes.status, 201);
    const evBody = await evRes.json();
    assert.equal(evBody.accepted, true);
    assert.equal('upiPin' in evBody.event.metadata, false);

    // Invalid input rejection
    const badRes = await fetch(`${srv.baseUrl}/events`, {
      method: 'POST',
      headers: authHeaders(tokHostel, { 'Content-Type': 'application/json' }),
      body: JSON.stringify({ eventId: 'x', profileId: 'student_hostel', eventType: 'bad_type' })
    });
    assert.equal(badRes.status, 400);

    // Unauthorized/unknown profile returns 403
    const notFoundRes = await fetch(`${srv.baseUrl}/context/does_not_exist/dashboard`, {
      headers: authHeaders(tokHostel)
    });
    assert.equal(notFoundRes.status, 403);
  } finally {
    await srv.close();
  }
});
