import test from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import pg from 'pg';
import { createApp } from '../src/app.js';
import { withRlsTransaction } from '../src/security/rlsContext.js';
import { env } from '../src/config/env.js';

function requestJson(baseUrl, path, { method = 'GET', body = null, token = null, headers = {} } = {}) {
  return new Promise((resolve, reject) => {
    const url = new URL(path, baseUrl);
    const payload = body ? JSON.stringify(body) : null;
    const req = http.request(
      url,
      {
        method,
        headers: {
          'Content-Type': 'application/json',
          ...(token ? { Authorization: `Bearer ${token}` } : {}),
          ...(payload ? { 'Content-Length': Buffer.byteLength(payload) } : {}),
          ...headers
        }
      },
      (res) => {
        let data = '';
        res.on('data', (c) => {
          data += c;
        });
        res.on('end', () => {
          try {
            resolve({ status: res.statusCode, headers: res.headers, body: JSON.parse(data) });
          } catch {
            resolve({ status: res.statusCode, headers: res.headers, body: data });
          }
        });
      }
    );
    req.on('error', reject);
    if (payload) req.write(payload);
    req.end();
  });
}

test('Security Phase 1: Comprehensive API Auth, RBAC, Isolation, Session & Neo4j Tests', async () => {
  const { app, authService } = createApp();
  await authService.init();
  const server = app.listen(0);
  const { port } = server.address();
  const baseUrl = `http://127.0.0.1:${port}`;

  try {
    // 1. Unauthenticated requests cannot access financial APIs
    const unauthTxns = await requestJson(baseUrl, '/api/v1/transactions/vikram');
    assert.equal(unauthTxns.status, 401);
    const unauthStream = await requestJson(baseUrl, '/api/v1/approvals/stream');
    assert.equal(unauthStream.status, 401); // 16. SSE protected

    // Register two unrelated real users (User A & User B) + business owner + employee
    const userARes = await requestJson(baseUrl, '/api/v1/auth/register', {
      method: 'POST',
      body: { email: 'alice@example.com', password: 'StrongPassword123!', displayName: 'Alice' }
    });
    assert.equal(userARes.status, 201);
    const tokenA = userARes.body.token;
    const profileA = userARes.body.user.authorizedProfileIds[0];

    const userBRes = await requestJson(baseUrl, '/api/v1/auth/register', {
      method: 'POST',
      body: { email: 'bob@example.com', password: 'StrongPassword456!', displayName: 'Bob' }
    });
    assert.equal(userBRes.status, 201);
    const tokenB = userBRes.body.token;
    const profileB = userBRes.body.user.authorizedProfileIds[0];

    // Positive check: User A can read own transactions & dashboard
    const ownTxns = await requestJson(baseUrl, `/api/v1/transactions/${profileA}`, { token: tokenA });
    assert.equal(ownTxns.status, 200);

    // 2. User A cannot retrieve User B's transactions
    const crossTxns = await requestJson(baseUrl, `/api/v1/transactions/${profileB}`, { token: tokenA });
    assert.equal(crossTxns.status, 403);

    // 3. User A cannot modify User B's settings/budgets
    const crossPatch = await requestJson(baseUrl, `/api/v1/profiles/${profileB}/settings`, {
      method: 'PATCH',
      token: tokenA,
      body: { displayName: 'Hacked Bob' }
    });
    assert.equal(crossPatch.status, 403);

    // 4. Changing profileId in body does not bypass authorization
    const crossAssess = await requestJson(baseUrl, '/api/v1/payments/assess', {
      method: 'POST',
      token: tokenA,
      body: {
        profileId: profileB,
        amountPaise: 5000,
        merchant: { name: 'Test', upiId: 't@mock', category: 'Food' }
      }
    });
    assert.equal(crossAssess.status, 403);

    // 23. Financial assistant cannot retrieve another user's data
    const crossAssist = await requestJson(baseUrl, '/api/v1/assistant/query', {
      method: 'POST',
      token: tokenA,
      body: { profileId: profileB, question: 'What is my balance?' }
    });
    assert.equal(crossAssist.status, 403);

    // 24. Cached financial summaries remain isolated
    const crossDash = await requestJson(baseUrl, `/api/v1/context/${profileB}/dashboard`, { token: tokenA });
    assert.equal(crossDash.status, 403);

    // 25. Financial exports enforce resource-level authorization
    const crossExport = await requestJson(baseUrl, `/api/v1/transactions/${profileB}/export`, { token: tokenA });
    assert.equal(crossExport.status, 403);

    // 21. Neo4j/Graph queries cannot expose unrelated relationship graphs
    const crossGraph = await requestJson(baseUrl, '/api/v1/graph/velraj/business', { token: tokenA });
    assert.equal(crossGraph.status, 403);

    // 22. Demo users cannot access production financial data
    const demoVikram = await requestJson(baseUrl, '/api/v1/auth/demo-login', {
      method: 'POST',
      body: { profileId: 'vikram' }
    });
    assert.equal(demoVikram.status, 200);
    const demoCrossProd = await requestJson(baseUrl, `/api/v1/transactions/${profileA}`, {
      token: demoVikram.body.token
    });
    assert.equal(demoCrossProd.status, 403);

    // 6, 7, 8, 9. Dependent vs Parent permissions
    const demoTeen = await requestJson(baseUrl, '/api/v1/auth/demo-login', {
      method: 'POST',
      body: { profileId: 'teenager' }
    });
    const teenToken = demoTeen.body.token;

    const teenApproveOwn = await requestJson(baseUrl, '/api/v1/approvals/req_art/resolve', {
      method: 'POST',
      token: teenToken,
      body: { actorProfileId: 'teenager', decision: 'approved' }
    });
    assert.equal(teenApproveOwn.status, 403);

    const teenModifyLimit = await requestJson(baseUrl, '/api/v1/profiles/teenager/settings', {
      method: 'PATCH',
      token: teenToken,
      body: { approvalThreshold: 5000 }
    });
    assert.equal(teenModifyLimit.status, 403);

    const demoParent = await requestJson(baseUrl, '/api/v1/auth/demo-login', {
      method: 'POST',
      body: { profileId: 'parent' }
    });
    const parentCrossFamily = await requestJson(baseUrl, '/api/v1/graph/velraj/family', {
      token: demoParent.body.token
    });
    assert.equal(parentCrossFamily.status, 403);

    // 5, 10, 11, 12. Business owner invites employee; employee cannot promote self or export reports; revocation works
    const bizOwnerRes = await requestJson(baseUrl, '/api/v1/auth/register', {
      method: 'POST',
      body: {
        email: 'owner@biz.com',
        password: 'OwnerPassword123!',
        displayName: 'Biz Owner',
        workspaceType: 'business'
      }
    });
    const ownerToken = bizOwnerRes.body.token;
    const bizWorkspaceId = bizOwnerRes.body.user.activeWorkspaceId;
    const bizProfileId = bizOwnerRes.body.user.authorizedProfileIds[0];

    const addEmpRes = await requestJson(baseUrl, `/api/v1/workspaces/${bizWorkspaceId}/members`, {
      method: 'POST',
      token: ownerToken,
      body: { email: 'bob@example.com', role: 'business_employee' }
    });
    assert.equal(addEmpRes.status, 201);

    const empLogin = await requestJson(baseUrl, '/api/v1/auth/login', {
      method: 'POST',
      body: { email: 'bob@example.com', password: 'StrongPassword456!' }
    });
    const empToken = empLogin.body.token;

    // Employee CAN read business transactions
    const empRead = await requestJson(baseUrl, `/api/v1/transactions/${bizProfileId}`, { token: empToken });
    assert.equal(empRead.status, 200);

    // 11. Employee CANNOT export confidential financial reports
    const empExport = await requestJson(baseUrl, `/api/v1/transactions/${bizProfileId}/export`, { token: empToken });
    assert.equal(empExport.status, 403);

    // 10. Employee CANNOT promote themselves
    const empPromote = await requestJson(baseUrl, `/api/v1/workspaces/${bizWorkspaceId}/members`, {
      method: 'POST',
      token: empToken,
      body: { email: 'bob@example.com', role: 'business_admin' }
    });
    assert.equal(empPromote.status, 403);

    // 5. Changing workspace ID in member listing fails
    const otherWsId = userARes.body.user.activeWorkspaceId;
    const crossWsMembers = await requestJson(baseUrl, `/api/v1/workspaces/${otherWsId}/members`, { token: empToken });
    assert.equal(crossWsMembers.status, 403);

    // 12. Revoking employee immediately prevents access
    const revokeEmp = await requestJson(
      baseUrl,
      `/api/v1/workspaces/${bizWorkspaceId}/members/${userBRes.body.user.userId}`,
      { method: 'DELETE', token: ownerToken }
    );
    assert.equal(revokeEmp.status, 200);

    const empAfterRevoke = await requestJson(baseUrl, `/api/v1/transactions/${bizProfileId}`, { token: empToken });
    assert.equal(empAfterRevoke.status, 403);

    // 15. Unauthorized users cannot access Infrastructure Console; infra_admin CAN
    const userMetrics = await requestJson(baseUrl, '/api/v1/system/metrics', { token: tokenA });
    assert.equal(userMetrics.status, 403);

    const adminLogin = await requestJson(baseUrl, '/api/v1/auth/demo-login', {
      method: 'POST',
      body: { profileId: 'admin' }
    });
    const adminMetrics = await requestJson(baseUrl, '/api/v1/system/metrics', {
      token: adminLogin.body.token
    });
    assert.equal(adminMetrics.status, 200);

    // 13 & 14. Expired & Revoked sessions are rejected
    const expiredSess = await authService.createSession(userARes.body.user.userId, null, -1000);
    const expiredRes = await requestJson(baseUrl, `/api/v1/transactions/${profileA}`, { token: expiredSess.rawToken });
    assert.equal(expiredRes.status, 401);

    await requestJson(baseUrl, '/api/v1/auth/logout', { method: 'POST', token: tokenA });
    const revokedRes = await requestJson(baseUrl, `/api/v1/transactions/${profileA}`, { token: tokenA });
    assert.equal(revokedRes.status, 401);
  } finally {
    await new Promise((resolve) => server.close(resolve));
  }
});

test('Security Phase 1: PostgreSQL RLS Enforcement, Restricted Role & Connection Pool Isolation', async () => {
  if (!env.DATABASE_URL) return;
  const adminPool = new pg.Pool({ connectionString: env.DATABASE_URL });
  const appUrl = new URL(env.DATABASE_URL);
  appUrl.username = 'finos_app_user';
  appUrl.password = 'finos_app_secret_pw';
  const appPool = new pg.Pool({ connectionString: appUrl.toString() });

  try {
    // 19. Restricted application database role cannot bypass RLS and is not superuser
    const roleRes = await adminPool.query(
      "SELECT rolsuper, rolbypassrls FROM pg_roles WHERE rolname = 'finos_app_user'"
    );
    assert.equal(roleRes.rowCount, 1);
    assert.equal(roleRes.rows[0].rolsuper, false);
    assert.equal(roleRes.rows[0].rolbypassrls, false);

    // 17. PostgreSQL RLS rejects unauthorized SELECT operations
    const rlsSelect = await withRlsTransaction(
      appPool,
      async (client) => {
        const res = await client.query("SELECT txn_id FROM finos_transactions WHERE profile_id = 'velraj'");
        return res.rowCount;
      },
      { userId: 'usr_demo_ramesh', authorizedProfileIds: ['ramesh'], rlsMode: '' }
    );
    assert.equal(rlsSelect, 0);

    // 18. PostgreSQL RLS rejects unauthorized INSERT and UPDATE operations
    await assert.rejects(
      withRlsTransaction(
        appPool,
        async (client) => {
          await client.query(
            `INSERT INTO finos_transactions (txn_id, profile_id, entity_id, bank_account_id, type, amount_paise, merchant, timestamp, status, utr)
             VALUES ('TXN-RLS-FORGE', 'velraj', 'personal', 'bank_default', 'debit', 100, '{}'::jsonb, NOW(), 'successful', 'UTR-FORGE')`
          );
        },
        { userId: 'usr_demo_ramesh', authorizedProfileIds: ['ramesh'], rlsMode: '' }
      ),
      /row-level security policy/
    );

    // 20. Connection pooling does not leak identity context between requests on same pool
    const singlePool = new pg.Pool({ connectionString: appUrl.toString(), max: 1 });
    try {
      const first = await withRlsTransaction(
        singlePool,
        async (client) => (await client.query("SELECT count(*)::int AS cnt FROM finos_transactions WHERE profile_id = 'velraj'")).rows[0].cnt,
        { userId: 'usr_demo_velraj', authorizedProfileIds: ['velraj'], rlsMode: '' }
      );
      assert.ok(first > 0);

      const second = await withRlsTransaction(
        singlePool,
        async (client) => (await client.query("SELECT count(*)::int AS cnt FROM finos_transactions WHERE profile_id = 'velraj'")).rows[0].cnt,
        { userId: 'usr_demo_ramesh', authorizedProfileIds: ['ramesh'], rlsMode: '' }
      );
      assert.equal(second, 0);
    } finally {
      await singlePool.end();
    }
  } finally {
    await adminPool.end();
    await appPool.end();
  }
});
