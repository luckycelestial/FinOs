import { useState, useEffect, useCallback, useRef } from 'react';
import { finosApi } from '../services/finosApi';
import { getPersonaConfig } from '../config/personaEngine';

export function buildFallbackDashboard(personaId, profileId) {
  const cfg = getPersonaConfig(personaId);
  return {
    demoOnly: true,
    configVersion: 'fallback-local',
    profileId,
    persona: cfg.id,
    evaluatedAt: new Date().toISOString(),
    rankedQuickActionIds: cfg.quickActions.map((q) => q.id),
    rankedModuleIds: cfg.modules.map((m) => m.id),
    insights: cfg.insights.map((ins) => ({
      id: ins.id,
      type: 'fallback',
      severity: ins.type === 'warning' ? 'warning' : ins.type === 'positive' ? 'positive' : 'info',
      title: ins.title,
      message: ins.message,
      metric: ins.metric || 'Offline',
      supportingData: {},
      associatedFeatureId: cfg.modules[0]?.id || 'scan_pay',
      generatedAt: new Date().toISOString()
    })),
    relevanceScores: {},
    rankingExplanations: {},
    mandatoryFeatures: ['scan_pay', 'security_controls'],
    pinnedFeatures: []
  };
}

export function useFinancialContext(profileId, personaId) {
  const [dashboard, setDashboard] = useState(() => buildFallbackDashboard(personaId, profileId));
  const [source, setSource] = useState('fallback'); // 'backend' | 'fallback'
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);

  const activeProfileRef = useRef(profileId);
  const requestSeqRef = useRef(0);
  const abortRef = useRef(null);

  useEffect(() => {
    activeProfileRef.current = profileId;
  }, [profileId]);

  const loadDashboard = useCallback(async () => {
    if (abortRef.current) {
      abortRef.current.abort();
    }
    const controller = new AbortController();
    abortRef.current = controller;
    const seq = ++requestSeqRef.current;
    const targetProfile = profileId;
    const targetPersona = personaId;

    setLoading(true);
    setError(null);

    try {
      const data = await finosApi.fetchDashboard(targetProfile, controller.signal);
      // Guard against stale responses after rapid profile switching
      if (seq !== requestSeqRef.current || activeProfileRef.current !== targetProfile) {
        return;
      }
      setDashboard(data);
      setSource('backend');
      setLoading(false);
    } catch (err) {
      if (err.name === 'AbortError') return;
      if (seq !== requestSeqRef.current || activeProfileRef.current !== targetProfile) {
        return;
      }
      setDashboard(buildFallbackDashboard(targetPersona, targetProfile));
      setSource('fallback');
      setError(err.message || 'Context Engine unavailable');
      setLoading(false);
    }
  }, [profileId, personaId]);

  useEffect(() => {
    loadDashboard();
    return () => {
      if (abortRef.current) abortRef.current.abort();
    };
  }, [loadDashboard]);

  const trackEvent = useCallback(
    async (eventType, featureId = null, metadata = {}) => {
      const targetProfile = activeProfileRef.current;
      const eventPayload = {
        eventId: `ev_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`,
        profileId: targetProfile,
        eventType,
        featureId,
        timestamp: new Date().toISOString(),
        metadata
      };
      try {
        await finosApi.postEvent(eventPayload);
        await loadDashboard();
      } catch (_err) {
        // Non-blocking in demo fallback mode
      }
    },
    [loadDashboard]
  );

  const syncSnapshot = useCallback(
    async (snapshot) => {
      const targetProfile = activeProfileRef.current;
      try {
        await finosApi.postDemoSnapshot(targetProfile, snapshot);
        await loadDashboard();
      } catch (_err) {
        // Graceful fallback when backend is offline
      }
    },
    [loadDashboard]
  );

  const togglePinFeature = useCallback(
    async (featureId) => {
      const targetProfile = activeProfileRef.current;
      const currentPins = new Set(dashboard.pinnedFeatures || []);
      const nextPins = currentPins.has(featureId)
        ? [...currentPins].filter((id) => id !== featureId)
        : [...currentPins, featureId];

      try {
        await finosApi.updatePreferences(targetProfile, { pinnedFeatures: nextPins });
        await finosApi.postEvent({
          eventId: `ev_pin_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
          profileId: targetProfile,
          eventType: 'feature_pinned',
          featureId,
          timestamp: new Date().toISOString(),
          metadata: { pinned: !currentPins.has(featureId) }
        });
        await loadDashboard();
        return true;
      } catch (_err) {
        return false;
      }
    },
    [dashboard.pinnedFeatures, loadDashboard]
  );

  return {
    dashboard,
    source,
    loading,
    error,
    refresh: loadDashboard,
    trackEvent,
    syncSnapshot,
    togglePinFeature
  };
}
