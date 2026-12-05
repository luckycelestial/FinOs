// Centralized FinOS Context Engine API Client (Demo-Only)

export function getApiBaseUrl() {
  return (import.meta.env.VITE_FINOS_API_URL || '/api/v1').replace(/\/$/, '');
}

function readCsrfCookie() {
  if (typeof document === 'undefined') return '';
  const match = String(document.cookie || '').match(/(?:^|;\s*)finos_csrf=([^;]+)/);
  return match ? decodeURIComponent(match[1]) : '';
}

async function requestJson(path, options = {}) {
  const controller = new AbortController();
  const timeoutMs = options.timeoutMs ?? 2500;
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  const method = (options.method || 'GET').toUpperCase();
  const csrf = method !== 'GET' && method !== 'HEAD' ? readCsrfCookie() : '';

  const externalSignal = options.signal;
  const onAbort = () => controller.abort();
  if (externalSignal) {
    if (externalSignal.aborted) {
      clearTimeout(timer);
      throw new DOMException('Aborted', 'AbortError');
    }
    externalSignal.addEventListener('abort', onAbort, { once: true });
  }

  try {
    const response = await fetch(`${getApiBaseUrl()}${path}`, {
      method,
      credentials: 'include',
      headers: {
        'Content-Type': 'application/json',
        ...(csrf ? { 'X-CSRF-Token': csrf } : {}),
        ...(options.headers || {})
      },
      body: options.body ? JSON.stringify(options.body) : undefined,
      signal: controller.signal
    });

    const data = await response.json().catch(() => ({}));
    if (!response.ok) {
      const err = new Error(data.message || `API request failed (${response.status})`);
      err.status = response.status;
      throw err;
    }
    return data;
  } finally {
    clearTimeout(timer);
    if (externalSignal) {
      externalSignal.removeEventListener('abort', onAbort);
    }
  }
}

export const finosApi = {
  fetchDashboard(profileId, signal) {
    return requestJson(`/context/${encodeURIComponent(profileId)}/dashboard`, { signal });
  },

  fetchExplanation(profileId, signal) {
    return requestJson(`/context/${encodeURIComponent(profileId)}/explanation`, { signal });
  },

  postEvent(eventPayload) {
    return requestJson('/events', {
      method: 'POST',
      body: eventPayload
    });
  },

  postDemoSnapshot(profileId, snapshot) {
    return requestJson(`/profiles/${encodeURIComponent(profileId)}/snapshot`, {
      method: 'POST',
      body: snapshot
    });
  },

  updatePreferences(profileId, preferences) {
    return requestJson(`/profiles/${encodeURIComponent(profileId)}/preferences`, {
      method: 'PATCH',
      body: preferences
    });
  },

  assessPayment(payload, signal) {
    return requestJson('/payments/assess', {
      method: 'POST',
      body: payload,
      signal
    });
  },

  fetchForecast(profileId, signal) {
    return requestJson(`/context/${encodeURIComponent(profileId)}/forecast`, { signal });
  },

  simulateForecast(profileId, scenario) {
    return requestJson(`/context/${encodeURIComponent(profileId)}/forecast/simulate`, {
      method: 'POST',
      body: scenario
    });
  },

  fetchAnomalies(profileId, signal) {
    return requestJson(`/context/${encodeURIComponent(profileId)}/anomalies`, { signal });
  },

  fetchApprovals(profileId, signal) {
    const query = profileId ? `?profileId=${encodeURIComponent(profileId)}` : '';
    return requestJson(`/approvals${query}`, { signal });
  },

  createApproval(payload) {
    return requestJson('/approvals', {
      method: 'POST',
      body: payload
    });
  },

  resolveApproval(requestId, payload) {
    return requestJson(`/approvals/${encodeURIComponent(requestId)}/resolve`, {
      method: 'POST',
      body: payload
    });
  },

  completeApproval(requestId, payload) {
    return requestJson(`/approvals/${encodeURIComponent(requestId)}/complete`, {
      method: 'POST',
      body: payload
    });
  },

  categorizeTransaction(payload) {
    return requestJson('/transactions/categorize', {
      method: 'POST',
      body: payload
    });
  },

  learnCategoryRule(payload) {
    return requestJson('/transactions/learn', {
      method: 'POST',
      body: payload
    });
  },

  queryAssistant(payload) {
    return requestJson('/assistant/query', {
      method: 'POST',
      body: payload,
      timeoutMs: 6000
    });
  },

  resetDemoBackend() {
    return requestJson('/demo/reset', {
      method: 'POST'
    });
  },

  fetchTransactions(profileId, params = {}, signal) {
    const qs = new URLSearchParams();
    Object.entries(params).forEach(([k, v]) => {
      if (v !== undefined && v !== null && v !== '' && v !== 'all') {
        qs.set(k, String(v));
      }
    });
    const suffix = qs.toString() ? `?${qs.toString()}` : '';
    return requestJson(`/transactions/${encodeURIComponent(profileId)}${suffix}`, { signal });
  },

  createTransaction(profileId, payload) {
    return requestJson(`/transactions/${encodeURIComponent(profileId)}`, {
      method: 'POST',
      body: payload
    });
  },

  updateTransaction(profileId, txnId, payload) {
    return requestJson(
      `/transactions/${encodeURIComponent(profileId)}/${encodeURIComponent(txnId)}`,
      {
        method: 'PATCH',
        body: payload
      }
    );
  },

  transitionTransactionStatus(profileId, txnId, payload) {
    return requestJson(
      `/transactions/${encodeURIComponent(profileId)}/${encodeURIComponent(txnId)}/status`,
      {
        method: 'POST',
        body: payload
      }
    );
  },

  refundTransaction(profileId, txnId, payload) {
    return requestJson(
      `/transactions/${encodeURIComponent(profileId)}/${encodeURIComponent(txnId)}/refund`,
      {
        method: 'POST',
        body: payload
      }
    );
  },

  fetchProfile(profileId) {
    return requestJson(`/profiles/${encodeURIComponent(profileId)}`);
  },

  updateProfileSettings(profileId, settings) {
    return requestJson(`/profiles/${encodeURIComponent(profileId)}/settings`, {
      method: 'PATCH',
      body: settings
    });
  },

  onboardUser(payload) {
    return requestJson('/auth/onboard', {
      method: 'POST',
      body: payload
    });
  },

  fetchFamilyGraph(profileId) {
    return requestJson(`/graph/${encodeURIComponent(profileId)}/family`);
  },

  addFamilyGraphMember(profileId, member) {
    return requestJson(`/graph/${encodeURIComponent(profileId)}/family`, {
      method: 'POST',
      body: member
    });
  },

  removeFamilyGraphMember(profileId, memberId) {
    return requestJson(
      `/graph/${encodeURIComponent(profileId)}/family/${encodeURIComponent(memberId)}`,
      { method: 'DELETE' }
    );
  },

  fetchBusinessGraph(profileId) {
    return requestJson(`/graph/${encodeURIComponent(profileId)}/business`);
  },

  addBusinessParty(profileId, party) {
    return requestJson(`/graph/${encodeURIComponent(profileId)}/business/party`, {
      method: 'POST',
      body: party
    });
  },

  settleBusinessParty(profileId, partyId) {
    return requestJson(
      `/graph/${encodeURIComponent(profileId)}/business/party/${encodeURIComponent(partyId)}/settle`,
      { method: 'POST', body: {} }
    );
  },

  fetchHealth() {
    return requestJson('/health');
  },

  fetchAggregates(profileId, signal) {
    return requestJson(`/aggregates/${encodeURIComponent(profileId)}`, { signal });
  },

  fetchSystemMetrics(signal) {
    return requestJson('/system/metrics', { signal });
  },

  processOutbox() {
    return requestJson('/system/outbox/process', { method: 'POST', body: {} });
  },

  runMinimization() {
    return requestJson('/system/minimize', { method: 'POST', body: {} });
  },

  runArchival() {
    return requestJson('/system/archive', { method: 'POST', body: {} });
  },

  runFailureLab(scenario) {
    return requestJson('/system/failure-lab', { method: 'POST', body: { scenario } });
  },

  getExportCsvUrl(profileId) {
    return `${getApiBaseUrl()}/transactions/${encodeURIComponent(profileId)}/export`;
  },

  register(payload) {
    return requestJson('/auth/register', { method: 'POST', body: payload });
  },

  login(payload) {
    return requestJson('/auth/login', { method: 'POST', body: payload });
  },

  demoLogin(profileId) {
    return requestJson('/auth/demo-login', { method: 'POST', body: { profileId } });
  },

  logout() {
    return requestJson('/auth/logout', { method: 'POST', body: {} });
  },

  getMe(signal) {
    return requestJson('/auth/me', { signal });
  },

  refreshSession() {
    return requestJson('/auth/refresh', { method: 'POST', body: {} });
  },

  listWorkspaceMembers(workspaceId) {
    return requestJson(`/workspaces/${encodeURIComponent(workspaceId)}/members`);
  },

  addWorkspaceMember(workspaceId, payload) {
    return requestJson(`/workspaces/${encodeURIComponent(workspaceId)}/members`, {
      method: 'POST',
      body: payload
    });
  },

  revokeWorkspaceMember(workspaceId, userId) {
    return requestJson(
      `/workspaces/${encodeURIComponent(workspaceId)}/members/${encodeURIComponent(userId)}`,
      { method: 'DELETE' }
    );
  }
};
