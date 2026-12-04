// Behaviour Tracking Domain Logic (Pure JS — Zero Express Imports)
// Validates, sanitizes (never stores PIN/OTP/credentials), deduplicates,
// and applies click-burst damping so spamming clicks does not skew rankings.

export const ALLOWED_EVENT_TYPES = new Set([
  'feature_opened',
  'quick_action_selected',
  'payment_completed',
  'savings_goal_updated',
  'approval_requested',
  'approval_resolved',
  'invoice_collected',
  'feature_pinned',
  'feature_dismissed',
  'context_changed'
]);

const SENSITIVE_KEYS = new Set([
  'pin',
  'upipin',
  'upi_pin',
  'otp',
  'password',
  'passcode',
  'cvv',
  'cardnumber',
  'accountnumber',
  'secret',
  'token',
  'credentials'
]);

export function sanitizeMetadata(metadata = {}) {
  if (!metadata || typeof metadata !== 'object' || Array.isArray(metadata)) {
    return {};
  }

  const clean = {};
  for (const [key, value] of Object.entries(metadata)) {
    const normalizedKey = key.toLowerCase().replace(/[^a-z0-9_]/g, '');
    if (SENSITIVE_KEYS.has(normalizedKey)) {
      continue; // Explicitly drop sensitive fields
    }
    if (typeof value === 'string') {
      clean[key] = value.slice(0, 120);
    } else if (typeof value === 'number' && Number.isFinite(value)) {
      clean[key] = value;
    } else if (typeof value === 'boolean') {
      clean[key] = value;
    }
  }
  return clean;
}

/**
 * Checks whether an incoming event duplicates an existing event by explicit eventId
 * or is a rapid repeat click of the same eventType + featureId within `dedupeWindowMs`.
 */
export function evaluateEventForIngestion(rawEvent, existingEvents = [], options = {}) {
  const dedupeWindowMs = options.dedupeWindowMs ?? 15_000;
  const maxBurstPerFeatureWindow = options.maxBurstPerFeatureWindow ?? 3;
  const burstWindowMs = options.burstWindowMs ?? 5 * 60_000;

  if (!rawEvent || !ALLOWED_EVENT_TYPES.has(rawEvent.eventType)) {
    return { accepted: false, reason: 'invalid_event_type' };
  }

  const timestampMs = rawEvent.timestamp ? Date.parse(rawEvent.timestamp) : Date.now();
  const safeIsoTimestamp = Number.isFinite(timestampMs)
    ? new Date(timestampMs).toISOString()
    : new Date().toISOString();

  const sanitizedMeta = sanitizeMetadata(rawEvent.metadata);
  const featureId = rawEvent.featureId || sanitizedMeta.featureId || null;

  const normalizedEvent = {
    eventId: rawEvent.eventId,
    profileId: rawEvent.profileId,
    eventType: rawEvent.eventType,
    featureId,
    timestamp: safeIsoTimestamp,
    metadata: sanitizedMeta
  };

  // 1. Exact eventId deduplication
  if (existingEvents.some((ev) => ev.eventId === normalizedEvent.eventId)) {
    return { accepted: false, duplicate: true, reason: 'duplicate_event_id', event: normalizedEvent };
  }

  // 2. Rapid duplicate suppression for click-like events within dedupeWindowMs
  const isClickLike =
    normalizedEvent.eventType === 'feature_opened' ||
    normalizedEvent.eventType === 'quick_action_selected';

  if (isClickLike && featureId) {
    const recentSame = existingEvents.find((ev) => {
      if (ev.profileId !== normalizedEvent.profileId) return false;
      if (ev.eventType !== normalizedEvent.eventType) return false;
      if (ev.featureId !== featureId) return false;
      const diff = Math.abs(Date.parse(normalizedEvent.timestamp) - Date.parse(ev.timestamp));
      return diff <= dedupeWindowMs;
    });

    if (recentSame) {
      return {
        accepted: false,
        duplicate: true,
        reason: 'rapid_repeat_suppressed',
        event: normalizedEvent
      };
    }

    // 3. Burst-click weight capping: still log or cap ranking contribution
    const burstCount = existingEvents.filter((ev) => {
      if (ev.profileId !== normalizedEvent.profileId) return false;
      if (ev.featureId !== featureId) return false;
      if (ev.eventType !== 'feature_opened' && ev.eventType !== 'quick_action_selected') return false;
      return Math.abs(Date.parse(normalizedEvent.timestamp) - Date.parse(ev.timestamp)) <= burstWindowMs;
    }).length;

    if (burstCount >= maxBurstPerFeatureWindow) {
      normalizedEvent.rankingWeightMultiplier = 0; // Stored for audit, zero ranking boost
    }
  }

  return {
    accepted: true,
    duplicate: false,
    event: normalizedEvent
  };
}
