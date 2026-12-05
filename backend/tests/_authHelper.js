export async function getDemoToken(apiBaseUrl, profileId) {
  const res = await fetch(`${apiBaseUrl}/auth/demo-login`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ profileId })
  });
  if (!res.ok) {
    throw new Error(`Demo login failed for ${profileId}: ${res.status}`);
  }
  const data = await res.json();
  return data.token;
}

export function authHeaders(token, extra = {}) {
  return {
    Authorization: `Bearer ${token}`,
    ...extra
  };
}
