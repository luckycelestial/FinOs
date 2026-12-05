import express from 'express';
import { z } from 'zod';
import { validate } from '../middleware/validate.js';
import { requireAuth, requirePermission } from '../security/authMiddleware.js';
import { PERMISSIONS } from '../security/permissions.js';

const registerSchema = z.object({
  email: z.string().email(),
  password: z.string().min(8).max(128),
  displayName: z.string().min(2).max(80),
  occupation: z.string().max(80).optional(),
  ageGroup: z.enum(['below_18', 'above_18']).optional().default('above_18'),
  workspaceType: z.enum(['personal', 'family', 'business']).optional().default('personal')
});

const loginSchema = z.object({
  email: z.string().email(),
  password: z.string().min(1).max(128)
});

const demoLoginSchema = z.object({
  profileId: z.string().min(1).max(64).regex(/^[a-zA-Z0-9_-]+$/)
});

const memberSchema = z.object({
  email: z.string().email(),
  role: z.string().min(2).max(40)
});

function setAuthCookies(res, session, env) {
  const isProd = env?.NODE_ENV === 'production';
  const maxAge = 24 * 60 * 60 * 1000;
  res.cookie('finos_sid', session.rawToken, {
    httpOnly: true,
    sameSite: 'lax',
    secure: isProd,
    path: '/',
    maxAge
  });
  res.cookie('finos_csrf', session.csrfToken, {
    httpOnly: false,
    sameSite: 'lax',
    secure: isProd,
    path: '/',
    maxAge
  });
}

function clearAuthCookies(res) {
  res.clearCookie('finos_sid', { path: '/' });
  res.clearCookie('finos_csrf', { path: '/' });
}

export function createAuthRouter({ authService, env }) {
  const router = express.Router();

  router.post(
    '/auth/register',
    validate({ body: registerSchema }),
    async (req, res, next) => {
      try {
        const result = await authService.registerUser({
          ...req.body,
          correlationId: req.correlationId
        });
        setAuthCookies(res, result, env);
        res.status(201).json({
          authenticated: true,
          token: result.rawToken,
          csrfToken: result.csrfToken,
          expiresAt: result.expiresAt,
          user: result.context
        });
      } catch (err) {
        next(err);
      }
    }
  );

  router.post(
    '/auth/login',
    validate({ body: loginSchema }),
    async (req, res, next) => {
      try {
        const result = await authService.loginUser({
          ...req.body,
          correlationId: req.correlationId
        });
        if (!result) {
          return res.status(401).json({
            error: 'Unauthorized',
            message: 'Invalid email or password.'
          });
        }
        setAuthCookies(res, result, env);
        res.json({
          authenticated: true,
          token: result.rawToken,
          csrfToken: result.csrfToken,
          expiresAt: result.expiresAt,
          user: result.context
        });
      } catch (err) {
        next(err);
      }
    }
  );

  router.post(
    '/auth/demo-login',
    validate({ body: demoLoginSchema }),
    async (req, res, next) => {
      try {
        const result = await authService.demoLogin(req.body.profileId, req.correlationId);
        setAuthCookies(res, result, env);
        res.json({
          demoOnly: true,
          authenticated: true,
          token: result.rawToken,
          csrfToken: result.csrfToken,
          expiresAt: result.expiresAt,
          user: result.context
        });
      } catch (err) {
        next(err);
      }
    }
  );

  router.post('/auth/logout', async (req, res, next) => {
    try {
      if (req.rawSessionToken) {
        await authService.revokeSession(req.rawSessionToken, req.correlationId);
      }
      clearAuthCookies(res);
      res.json({ authenticated: false, loggedOut: true });
    } catch (err) {
      next(err);
    }
  });

  router.post('/auth/refresh', requireAuth(authService), async (req, res, next) => {
    try {
      const oldToken = req.rawSessionToken;
      const nextSession = await authService.createSession(
        req.authContext.userId,
        req.authContext.activeWorkspaceId
      );
      await authService.revokeSession(oldToken, req.correlationId);
      const context = await authService.verifySession(nextSession.rawToken);
      setAuthCookies(res, nextSession, env);
      res.json({
        authenticated: true,
        token: nextSession.rawToken,
        csrfToken: nextSession.csrfToken,
        expiresAt: nextSession.expiresAt,
        user: context
      });
    } catch (err) {
      next(err);
    }
  });

  router.get('/auth/me', requireAuth(authService), (req, res) => {
    res.json({
      authenticated: true,
      csrfToken: req.authContext.csrfToken,
      user: req.authContext
    });
  });

  router.get(
    '/workspaces/:workspaceId/members',
    requireAuth(authService),
    async (req, res, next) => {
      try {
        const isMember = req.authContext.memberships.some(
          (m) => m.workspaceId === req.params.workspaceId && m.status === 'active'
        );
        if (!isMember) {
          return res.status(403).json({ error: 'Forbidden', message: 'Not a member of this workspace.' });
        }
        const members = await authService.listWorkspaceMembers(req.params.workspaceId);
        res.json({ workspaceId: req.params.workspaceId, members });
      } catch (err) {
        next(err);
      }
    }
  );

  router.post(
    '/workspaces/:workspaceId/members',
    requireAuth(authService),
    validate({ body: memberSchema }),
    async (req, res, next) => {
      try {
        const membership = req.authContext.memberships.find(
          (m) => m.workspaceId === req.params.workspaceId && m.status === 'active'
        );
        if (!membership || !['family_admin', 'business_owner', 'business_admin'].includes(membership.role)) {
          await authService.logSecurityEvent({
            correlationId: req.correlationId,
            userId: req.authContext.userId,
            sessionId: req.authContext.sessionId,
            eventType: 'permission_denied',
            workspaceId: req.params.workspaceId,
            outcome: 'denied'
          });
          return res.status(403).json({
            error: 'Forbidden',
            message: 'Workspace admin/owner role required to manage members.'
          });
        }
        const result = await authService.addOrUpdateWorkspaceMember({
          actorContext: req.authContext,
          workspaceId: req.params.workspaceId,
          targetEmail: req.body.email,
          role: req.body.role,
          correlationId: req.correlationId
        });
        res.status(201).json(result);
      } catch (err) {
        next(err);
      }
    }
  );

  router.delete(
    '/workspaces/:workspaceId/members/:userId',
    requireAuth(authService),
    async (req, res, next) => {
      try {
        const membership = req.authContext.memberships.find(
          (m) => m.workspaceId === req.params.workspaceId && m.status === 'active'
        );
        if (!membership || !['family_admin', 'business_owner', 'business_admin'].includes(membership.role)) {
          return res.status(403).json({
            error: 'Forbidden',
            message: 'Workspace admin/owner role required to revoke members.'
          });
        }
        const result = await authService.revokeWorkspaceMember({
          actorContext: req.authContext,
          workspaceId: req.params.workspaceId,
          targetUserId: req.params.userId,
          correlationId: req.correlationId
        });
        res.json(result);
      } catch (err) {
        next(err);
      }
    }
  );

  router.get(
    '/security/audit-logs',
    requireAuth(authService),
    requirePermission(authService, PERMISSIONS.CONSOLE_ACCESS),
    async (_req, res, next) => {
      try {
        const logs = await authService.listSecurityLogs(50);
        res.json({ logs });
      } catch (err) {
        next(err);
      }
    }
  );

  return router;
}
