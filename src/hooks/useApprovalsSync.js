import { useState, useEffect, useCallback } from 'react';
import { finosApi, getApiBaseUrl } from '../services/finosApi';

export function useApprovalsSync(profileId) {
  const [approvals, setApprovals] = useState([]);
  const [connected, setConnected] = useState(false);

  const loadApprovals = useCallback(async () => {
    try {
      const data = await finosApi.fetchApprovals(profileId);
      setApprovals(data.approvals || []);
    } catch (_err) {
      // Offline fallback handled by local ledger state
    }
  }, [profileId]);

  useEffect(() => {
    loadApprovals();
  }, [loadApprovals]);

  useEffect(() => {
    if (typeof EventSource === 'undefined') return undefined;

    const es = new EventSource(`${getApiBaseUrl()}/approvals/stream`);
    es.addEventListener('connected', () => setConnected(true));
    es.addEventListener('approval_update', () => {
      loadApprovals();
    });
    es.onerror = () => {
      setConnected(false);
    };

    return () => {
      es.close();
    };
  }, [loadApprovals]);

  return {
    approvals,
    sseConnected: connected,
    refreshApprovals: loadApprovals
  };
}
