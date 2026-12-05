import crypto from 'node:crypto';
import { hasPermission } from './permissions.js';
import { runWithRlsContext } from './rlsContext.js';

export function resolveProfileAlias(profileId) {
  if (profileId === 'student') return 'student_hostel';
  if (profileId === 'teen') return 'teenager';
  if (profileId === 'pro') return 'professional';
  return profileId;
}

export function extractSessionToken(req) {
  const cookieToken = req.cookies?.finos_sid;
  if (cookieToken) return { token: cookieToken, viaCookie: true };
  const authHeader = String(req.headers.authorization || '');
  if (authHeader.startsWith('Bearer ')) {
    return { token: authHeader.slice(7).trim(), viaCookie: false };
  }
  return { token: null, viaCookie: false };
}

export function attachAuthContext(authService) {
  return async (req, res, next) => {
    const correlationId = String(req.headers['x-correlation-id'] || `cor_${crypto.randomBytes(6).toString('hex')}`);
    req.correlationId = correlationId;
    res.setHeader('X-Correlation-Id', correlationId);

    const { token, viaCookie } = extractSessionToken(req);
    req.rawSessionToken = token;
    req.authViaCookie = viaCookie;

    if (!token) {
      req.authContext = null;
      return runWithRlsContext({ userId: '', authorizedProfileIds: [], rlsMode: '' }, () => next());
    }

    try {
      const ctx = await authService.verifySession(token);
      req.authContext = ctx;
      const rlsCtx = ctx
        ? {
            userId: ctx.userId,
            authorizedProfileIds: ctx.authorizedProfileIds,
            rlsMode: ctx.isInfraAdmin ? 'system_admin' : ''
          }
        : { userId: '', authorizedProfileIds: [], rlsMode: '' };
      return runWithRlsContext(rlsCtx, () => next());
    } catch (err) {
      return next(err);
    }
  };
}

export function requireAuth(authService) {
  return async (req, res, next) => {
    if (!req.authContext) {
      await authService.logSecurityEvent({
        correlationId: req.correlationId,
        eventType: 'unauthorized_access',
        resourceType: 'route',
        resourceId: req.originalUrl,
        outcome: 'denied'
      });
      return res.status(401).json({
        error: 'Unauthorized',
        message: 'Authentication required. Please sign in.'
      });
    }
    return next();
  };
}

export function requireCsrf(authService) {
  return async (req, res, next) => {
    if (!req.authViaCookie || !req.authContext) return next();
    if (['GET', 'HEAD', 'OPTIONS'].includes(req.method)) return next();
    const headerToken = String(req.headers['x-csrf-token'] || '');
    if (!headerToken || headerToken !== req.authContext.csrfToken) {
      await authService.logSecurityEvent({
        correlationId: req.correlationId,
        userId: req.authContext.userId,
        sessionId: req.authContext.sessionId,
        eventType: 'csrf_validation_failed',
        resourceId: req.originalUrl,
        outcome: 'denied'
      });
      return res.status(403).json({
        error: 'Forbidden',
        message: 'Invalid or missing CSRF token.'
      });
    }
    return next();
  };
}

export function requirePermission(authService, permission, extractProfileId = null) {
  return async (req, res, next) => {
    if (!req.authContext) {
      return res.status(401).json({ error: 'Unauthorized', message: 'Authentication required.' });
    }
    const rawPid =
      typeof extractProfileId === 'function'
        ? extractProfileId(req)
        : req.params?.profileId || req.body?.profileId || null;

    let targetWorkspaceId = null;
    if (rawPid && permission !== 'console:access') {
      const resolved = resolveProfileAlias(rawPid);
      const matchingMembership = (req.authContext.memberships || []).find(
        (m) => m.status === 'active' && m.workspace?.linkedProfileId === resolved
      );
      if (matchingMembership) {
        targetWorkspaceId = matchingMembership.workspaceId;
      }
    }

    if (!hasPermission(req.authContext, permission, targetWorkspaceId)) {
      await authService.logSecurityEvent({
        correlationId: req.correlationId,
        userId: req.authContext.userId,
        sessionId: req.authContext.sessionId,
        eventType: 'permission_denied',
        resourceType: 'permission',
        resourceId: permission,
        workspaceId: targetWorkspaceId,
        outcome: 'denied'
      });
      return res.status(403).json({
        error: 'Forbidden',
        message: `Insufficient permissions: requires ${permission}`
      });
    }
    return next();
  };
}

export function requireProfileAccess(authService, extractProfileId) {
  return async (req, res, next) => {
    if (!req.authContext) {
      return res.status(401).json({ error: 'Unauthorized', message: 'Authentication required.' });
    }
    const rawId = typeof extractProfileId === 'function' ? extractProfileId(req) : req.params.profileId;
    if (!rawId) return next();
    const resolved = resolveProfileAlias(rawId);

    if (!req.authContext.authorizedProfileIds.includes(resolved)) {
      await authService.logSecurityEvent({
        correlationId: req.correlationId,
        userId: req.authContext.userId,
        sessionId: req.authContext.sessionId,
        eventType: 'cross_workspace_attempt',
        resourceType: 'profile',
        resourceId: resolved,
        outcome: 'denied'
      });
      return res.status(403).json({
        error: 'Forbidden',
        message: 'You do not have access to this financial profile or workspace.'
      });
    }
    return next();
  };
}
