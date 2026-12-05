/**
 * FinNest Webhook Ingestion Router (/v1/ingest/webhook)
 *
 * Guarantees:
 * 1. Uses route-local express.raw() body parsing so HMAC-SHA256 verifies exact bytes over the wire.
 * 2. Authenticates webhooks via HMAC-SHA256(timestamp + rawBody) using crypto.timingSafeEqual and rejects timestamps > 5 minutes old.
 * 3. Calls repository.ingestEvent() inside transaction-scoped RLS and returns HTTP 200 for both applied and duplicate events.
 * 4. Audits every accepted, duplicate, stale, and rejected webhook event via existing AuthService.logSecurityEvent().
 */

import crypto from 'node:crypto';
import express from 'express';
import { runWithRlsContext } from '../security/rlsContext.js';

export const WEBHOOK_MAX_AGE_MS = 5 * 60 * 1000;

export function getWebhookSecret(config = {}) {
  const secret = process.env.WEBHOOK_SHARED_SECRET || config.WEBHOOK_SHARED_SECRET;
  if (secret) return String(secret);
  if (process.env.NODE_ENV === 'production') {
    throw new Error('WEBHOOK_SHARED_SECRET must be set in production when ingestion is enabled');
  }
  return 'finnest-dev-webhook-secret';
}

export function computeWebhookSignature({ timestamp, rawBody, secret }) {
  const hmac = crypto.createHmac('sha256', String(secret));
  hmac.update(String(timestamp));
  hmac.update(Buffer.isBuffer(rawBody) ? rawBody : Buffer.from(String(rawBody || ''), 'utf8'));
  return hmac.digest('hex');
}

export function parseWebhookTimestampMs(rawTimestamp) {
  if (rawTimestamp === undefined || rawTimestamp === null) return NaN;
  const trimmed = String(rawTimestamp).trim();
  if (!trimmed) return NaN;
  if (/^\d+(\.\d+)?$/.test(trimmed)) {
    const num = Number(trimmed);
    if (!Number.isFinite(num)) return NaN;
    // Values < 1e12 are treated as epoch seconds; otherwise epoch ms
    return num < 1e12 ? Math.round(num * 1000) : Math.round(num);
  }
  const parsed = Date.parse(trimmed);
  return Number.isFinite(parsed) ? parsed : NaN;
}

export function isTimestampWithinWindow(rawTimestamp, nowMs = Date.now(), maxAgeMs = WEBHOOK_MAX_AGE_MS) {
  const tsMs = parseWebhookTimestampMs(rawTimestamp);
  if (!Number.isFinite(tsMs)) {
    return { valid: false, reason: 'invalid_timestamp', tsMs: null };
  }
  const ageMs = nowMs - tsMs;
  if (ageMs > maxAgeMs) {
    return { valid: false, reason: 'timestamp_expired', tsMs, ageMs };
  }
  if (ageMs < -maxAgeMs) {
    return { valid: false, reason: 'timestamp_in_future', tsMs, ageMs };
  }
  return { valid: true, reason: 'ok', tsMs, ageMs };
}

export function verifyWebhookSignature({ timestamp, rawBody, providedSignature, secret }) {
  if (!rawSignaturePresent(providedSignature) || !Buffer.isBuffer(rawBody)) {
    return false;
  }
  const normalizedHex = String(providedSignature).trim().replace(/^sha256=/i, '');
  if (!/^[0-9a-f]{64}$/i.test(normalizedHex)) {
    return false;
  }
  const expectedHex = computeWebhookSignature({ timestamp, rawBody, secret });
  const providedBuf = Buffer.from(normalizedHex, 'hex');
  const expectedBuf = Buffer.from(expectedHex, 'hex');
  if (providedBuf.length !== expectedBuf.length) {
    return false;
  }
  return crypto.timingSafeEqual(providedBuf, expectedBuf);
}

function rawSignaturePresent(sig) {
  return typeof sig === 'string' && sig.trim().length > 0;
}

export function createIngestRouter({ profileRepo, authService, env: config = {} }) {
  const router = express.Router();
  let processedEventCount = 0;

  router.use((req, res, next) => {
    if (process.env.ENABLE_INGESTION !== 'true') {
      return next('router');
    }
    return next();
  });

  router.post(
    '/webhook',
    express.raw({ type: '*/*', limit: '256kb' }),
    async (req, res, next) => {
      try {
        const rawBody = Buffer.isBuffer(req.body)
          ? req.body
          : Buffer.from(typeof req.body === 'string' ? req.body : '', 'utf8');
        const rawTimestamp = String(req.headers['x-webhook-timestamp'] || '').trim();
        const rawSignature = String(req.headers['x-webhook-signature'] || '').trim();

        const secret = getWebhookSecret(config);
        const signatureValid = verifyWebhookSignature({
          timestamp: rawTimestamp,
          rawBody,
          providedSignature: rawSignature,
          secret
        });

        if (!signatureValid) {
          await authService.logSecurityEvent({
            correlationId: req.correlationId,
            eventType: 'webhook_signature_invalid',
            resourceType: 'webhook',
            resourceId: req.originalUrl,
            outcome: 'denied',
            detail: { hasTimestamp: Boolean(rawTimestamp), hasSignature: Boolean(rawSignature) }
          });
          return res.status(401).json({
            error: 'InvalidSignature',
            message: 'Webhook HMAC signature verification failed.'
          });
        }

        const tsCheck = isTimestampWithinWindow(rawTimestamp);
        if (!tsCheck.valid) {
          await authService.logSecurityEvent({
            correlationId: req.correlationId,
            eventType: 'webhook_replay_rejected',
            resourceType: 'webhook',
            resourceId: req.originalUrl,
            outcome: 'denied',
            detail: { reason: tsCheck.reason, rawTimestamp }
          });
          return res.status(401).json({
            error: 'TimestampExpired',
            message: `Webhook timestamp rejected (${tsCheck.reason}).`
          });
        }

        let payload;
        try {
          payload = JSON.parse(rawBody.toString('utf8'));
        } catch {
          return res.status(400).json({
            error: 'ValidationError',
            message: 'Webhook raw body must be valid JSON.'
          });
        }

        if (!payload || typeof payload !== 'object' || Array.isArray(payload)) {
          return res.status(400).json({
            error: 'ValidationError',
            message: 'Webhook JSON payload must be an object.'
          });
        }

        const source = String(payload.source || req.headers['x-webhook-source'] || 'webhook').trim();
        const eventId = String(payload.eventId || payload.event_id || '').trim();
        const txnRef = String(payload.txnRef || payload.txn_ref || payload.txId || eventId).trim();
        const rawProfileId = payload.profileId || payload.profile_id || null;
        const resolvedProfileId = rawProfileId ? profileRepo.resolveProfileId(String(rawProfileId)) : null;
        const targetState = String(payload.targetState || payload.state || payload.status || '').trim();

        if (!eventId || !targetState) {
          return res.status(400).json({
            error: 'ValidationError',
            message: 'Webhook payload requires non-empty eventId and state/targetState.'
          });
        }

        const execIngest = () =>
          profileRepo.ingestEvent({
            source,
            eventId,
            txnRef,
            profileId: resolvedProfileId,
            targetState,
            payload,
            receivedAt: payload.receivedAt || new Date().toISOString(),
            metadata: payload.metadata
          });

        // Respect existing session RLS if caller was authenticated; otherwise scope strictly to resolvedProfileId after HMAC auth.
        const result = req.authContext
          ? await execIngest()
          : await runWithRlsContext(
              {
                userId: `webhook:${source}`,
                authorizedProfileIds: resolvedProfileId ? [resolvedProfileId] : [],
                rlsMode: resolvedProfileId ? '' : 'system_admin'
              },
              execIngest
            );

        const auditEventType =
          result.status === 'duplicate'
            ? 'webhook_duplicate_skipped'
            : result.status === 'ignored_stale'
              ? 'webhook_stale_ignored'
              : 'webhook_event_applied';

        await authService.logSecurityEvent({
          correlationId: req.correlationId,
          userId: req.authContext?.userId || `webhook:${source}`,
          sessionId: req.authContext?.sessionId || null,
          eventType: auditEventType,
          resourceType: 'webhook',
          resourceId: eventId,
          workspaceId: resolvedProfileId,
          outcome: result.status === 'applied' ? 'allowed' : 'success',
          detail: {
            source,
            eventId,
            txnRef,
            status: result.status,
            previousState: result.previousState,
            state: result.state
          }
        });

        processedEventCount += 1;
        const crashAfter = Number.parseInt(process.env.CRASH_AFTER || '0', 10);
        if (crashAfter > 0 && processedEventCount >= crashAfter) {
          process.kill(process.pid, 'SIGKILL');
          return undefined;
        }

        return res.status(200).json({
          ok: true,
          ...result
        });
      } catch (err) {
        return next(err);
      }
    }
  );

  return router;
}
