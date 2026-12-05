import test from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import { createApp } from '../src/app.js';
import { ContextCacheManager } from '../src/domain/contextCache.js';
import { CLICKHOUSE_ANALYTICS_DDL } from '../src/domain/archivalExporter.js';

function requestJson(baseUrl, path, { method = 'GET', body = null, headers = {} } = {}) {
  return new Promise((resolve, reject) => {
    const url = new URL(path, baseUrl);
    const payload = body ? JSON.stringify(body) : null;
    const req = http.request(
      url,
      {
        method,
        headers: {
          'Content-Type': 'application/json',
          ...(payload ? { 'Content-Length': Buffer.byteLength(payload) } : {}),
          ...headers,
        },
      },
      (res) => {
        let data = '';
        res.on('data', (chunk) => {
          data += chunk;
        });
        res.on('end', () => {
          try {
            resolve({ status: res.statusCode, body: JSON.parse(data) });
          } catch {
            resolve({ status: res.statusCode, body: data });
          }
        });
      }
    );
    req.on('error', reject);
    if (payload) req.write(payload);
    req.end();
  });
}

test('ContextCacheManager handles hit/miss, TTL, and invalidation', async () => {
  const cache = new ContextCacheManager({ ttlMs: 5000, maxEntries: 10 });
  assert.equal(await cache.get('p1', 'v1'), null);

  await cache.set('p1', 'v1', { balance: 12000 });
  const hit = await cache.get('p1', 'v1');
  assert.equal(hit.cacheTier, 'memory');
  assert.equal(hit.payload.balance, 12000);

  await cache.invalidate('p1');
  assert.equal(await cache.get('p1', 'v1'), null);

  const stats = cache.stats();
  assert.ok(stats.hits >= 1);
  assert.ok(stats.misses >= 2);
});

test('ClickHouse archival DDL defines MergeTree ledger table', () => {
  assert.match(CLICKHOUSE_ANALYTICS_DDL, /finos_analytics\.transactions/);
  assert.match(CLICKHOUSE_ANALYTICS_DDL, /MergeTree/);
});

test('Scalability P0/P1/P2 endpoints respond and dashboard cache invalidates on events', async () => {
  const { app } = createApp();
  const server = app.listen(0);
  const { port } = server.address();
  const baseUrl = `http://127.0.0.1:${port}`;

  try {
    const proLogin = await requestJson(baseUrl, '/api/v1/auth/demo-login', {
      method: 'POST',
      body: { profileId: 'professional' }
    });
    const proToken = proLogin.body.token;
    const velLogin = await requestJson(baseUrl, '/api/v1/auth/demo-login', {
      method: 'POST',
      body: { profileId: 'velraj' }
    });
    const velToken = velLogin.body.token;
    const adminLogin = await requestJson(baseUrl, '/api/v1/auth/demo-login', {
      method: 'POST',
      body: { profileId: 'admin' }
    });
    const adminToken = adminLogin.body.token;
    const auth = (t) => ({ Authorization: `Bearer ${t}` });

    const aggRes = await requestJson(baseUrl, '/api/v1/aggregates/professional', { headers: auth(proToken) });
    assert.equal(aggRes.status, 200);
    assert.ok(Array.isArray(aggRes.body.daily));
    assert.ok(Array.isArray(aggRes.body.monthly));

    const outboxStatsRes = await requestJson(baseUrl, '/api/v1/system/outbox/stats', { headers: auth(adminToken) });
    assert.equal(outboxStatsRes.status, 200);
    assert.ok('pending' in outboxStatsRes.body.outbox);
    assert.ok('hits' in outboxStatsRes.body.contextCache);

    const outboxProcRes = await requestJson(baseUrl, '/api/v1/system/outbox/process', {
      method: 'POST',
      headers: auth(adminToken),
      body: { batchSize: 10 },
    });
    assert.equal(outboxProcRes.status, 200);
    assert.ok('processed' in outboxProcRes.body);

    const minRes = await requestJson(baseUrl, '/api/v1/system/minimize', {
      method: 'POST',
      headers: auth(adminToken),
      body: { eventRetentionDays: 30, outboxRetentionDays: 7 },
    });
    assert.equal(minRes.status, 200);
    assert.ok('prunedEvents' in minRes.body);

    const dash1 = await requestJson(baseUrl, '/api/v1/context/professional/dashboard', { headers: auth(proToken) });
    assert.equal(dash1.status, 200);

    const dash2 = await requestJson(baseUrl, '/api/v1/context/professional/dashboard', { headers: auth(proToken) });
    assert.equal(dash2.status, 200);

    const statsAfterHit = await requestJson(baseUrl, '/api/v1/system/outbox/stats', { headers: auth(adminToken) });
    assert.equal(statsAfterHit.body.contextCache.hits, 1);

    const evtRes = await requestJson(baseUrl, '/api/v1/events', {
      method: 'POST',
      headers: auth(proToken),
      body: {
        eventId: 'evt_scale_1',
        profileId: 'professional',
        eventType: 'quick_action_selected',
        featureId: 'scan_qr',
        metadata: { source: 'scalability_test' },
      },
    });
    assert.equal(evtRes.status, 201);

    const dash3 = await requestJson(baseUrl, '/api/v1/context/professional/dashboard', { headers: auth(proToken) });
    assert.equal(dash3.status, 200);

    const statsAfterInvalidation = await requestJson(baseUrl, '/api/v1/system/outbox/stats', { headers: auth(adminToken) });
    assert.equal(statsAfterInvalidation.body.contextCache.misses, 2);

    const metricsRes = await requestJson(baseUrl, '/api/v1/system/metrics', { headers: auth(adminToken) });
    assert.equal(metricsRes.status, 200);
    assert.ok(metricsRes.body.runtime.totalRequests >= 1);
    assert.ok(metricsRes.body.runtime.intelligenceCalls.contextDashboard >= 3);

    const labFunds = await requestJson(baseUrl, '/api/v1/system/failure-lab', {
      method: 'POST',
      headers: auth(adminToken),
      body: { scenario: 'insufficient_funds' },
    });
    assert.equal(labFunds.status, 200);
    assert.equal(labFunds.body.passedInvariant, true);

    const labDup = await requestJson(baseUrl, '/api/v1/system/failure-lab', {
      method: 'POST',
      headers: auth(adminToken),
      body: { scenario: 'duplicate_event' },
    });
    assert.equal(labDup.status, 200);
    assert.equal(labDup.body.passedInvariant, true);

    const assessSupplier = await requestJson(baseUrl, '/api/v1/payments/assess', {
      method: 'POST',
      headers: auth(velToken),
      body: {
        profileId: 'velraj',
        amountPaise: 50000,
        merchant: { name: 'Metro Paper & Packaging', upiId: 'metropack@mock', category: 'Supplier Payment' },
      },
    });
    assert.equal(assessSupplier.status, 200);
    assert.equal(assessSupplier.body.categorization.entityType, 'business');

    const assistantRes = await requestJson(baseUrl, '/api/v1/assistant/query', {
      method: 'POST',
      headers: auth(velToken),
      body: { profileId: 'velraj', question: 'Which customers owe my business money?' },
    });
    assert.equal(assistantRes.status, 200);
    assert.match(assistantRes.body.answer, /Urban Craft Cafe|Studio North Co-op/);
  } finally {
    await new Promise((resolve) => server.close(resolve));
  }
});
