import crypto from 'node:crypto';
import argon2 from 'argon2';
import { getPermissionsForRoles, ROLE_PERMISSIONS } from './permissions.js';
import { withRlsTransaction } from './rlsContext.js';
import { normalizeTransaction } from '../domain/transactionService.js';
import { toPaise } from '../domain/money.js';

const ARGON2_OPTIONS = {
  type: argon2.argon2id,
  memoryCost: 65536,
  timeCost: 3,
  parallelism: 1
};

const DEMO_SEED_SPECS = [
  { profileId: 'ramesh', email: 'ramesh@finos.demo', displayName: 'Ramesh Kumar', workspaceType: 'personal', role: 'individual_owner' },
  { profileId: 'ashok', email: 'ashok@finos.demo', displayName: 'Ashok Verma', workspaceType: 'personal', role: 'individual_owner' },
  { profileId: 'vikram', email: 'vikram@finos.demo', displayName: 'Vikram Sharma', workspaceType: 'family', role: 'family_admin' },
  { profileId: 'velraj', email: 'velraj@finos.demo', displayName: 'Velraj Nair', workspaceType: 'business', role: 'business_owner' },
  { profileId: 'teenager', email: 'teenager@finos.demo', displayName: 'Aarav (Teen)', workspaceType: 'family', role: 'dependent' },
  { profileId: 'student_hostel', email: 'student_hostel@finos.demo', displayName: 'Rohan (Hostel)', workspaceType: 'personal', role: 'individual_owner' },
  { profileId: 'student_dayscholar', email: 'student_dayscholar@finos.demo', displayName: 'Ananya (Day Scholar)', workspaceType: 'personal', role: 'individual_owner' },
  { profileId: 'professional', email: 'professional@finos.demo', displayName: 'Arjun (Pro)', workspaceType: 'personal', role: 'individual_owner' },
  { profileId: 'parent', email: 'parent@finos.demo', displayName: 'Meera (Parent)', workspaceType: 'family', role: 'parent_guardian', extraProfiles: ['teenager'] },
  { profileId: 'business', email: 'business@finos.demo', displayName: 'Kiran (Business)', workspaceType: 'business', role: 'business_owner' },
  { profileId: 'admin', email: 'admin@finos.demo', displayName: 'FinOS Infra Admin', workspaceType: 'personal', role: 'infra_admin', isInfraAdmin: true }
];

function sha256(val) {
  return crypto.createHash('sha256').update(String(val)).digest('hex');
}

function randomToken() {
  return crypto.randomBytes(32).toString('hex');
}

export class AuthService {
  constructor({ pool = null, profileRepo = null, env = {} } = {}) {
    this.pool = pool;
    this.profileRepo = profileRepo;
    this.env = env;
    this.sessionTtlMs = 24 * 60 * 60 * 1000;

    // In-memory store for test / no-DB mode
    this.memUsers = new Map();
    this.memUsersByEmail = new Map();
    this.memWorkspaces = new Map();
    this.memMemberships = [];
    this.memSessions = new Map();
    this.memAuditLogs = [];
    this.initialized = false;
  }

  async init() {
    if (this.initialized) return;
    const demoHash = await argon2.hash('finos-demo-only', ARGON2_OPTIONS);

    if (!this.pool) {
      for (const spec of DEMO_SEED_SPECS) {
        const userId = `usr_demo_${spec.profileId}`;
        const wsId = `ws_demo_${spec.profileId}`;
        const user = {
          userId,
          email: spec.email,
          passwordHash: demoHash,
          displayName: spec.displayName,
          isDemo: true,
          isInfraAdmin: Boolean(spec.isInfraAdmin)
        };
        this.memUsers.set(userId, user);
        this.memUsersByEmail.set(spec.email, user);

        if (spec.profileId !== 'admin') {
          this.memWorkspaces.set(wsId, {
            workspaceId: wsId,
            name: `${spec.displayName} Workspace`,
            workspaceType: spec.workspaceType,
            ownerUserId: userId,
            linkedProfileId: spec.profileId,
            isDemo: true
          });
          this.memMemberships.push({
            membershipId: `mem_demo_${spec.profileId}`,
            workspaceId: wsId,
            userId,
            role: spec.role,
            permissions: [],
            status: 'active'
          });
        }
        if (spec.extraProfiles) {
          for (const ep of spec.extraProfiles) {
            this.memMemberships.push({
              membershipId: `mem_demo_${spec.profileId}_${ep}`,
              workspaceId: `ws_demo_${ep}`,
              userId,
              role: spec.role,
              permissions: [],
              status: 'active'
            });
          }
        }
      }
      this.initialized = true;
      return;
    }

    await withRlsTransaction(
      this.pool,
      async (client) => {
        for (const spec of DEMO_SEED_SPECS) {
          const userId = `usr_demo_${spec.profileId}`;
          const wsId = `ws_demo_${spec.profileId}`;
          await client.query(
            `INSERT INTO finos_users (user_id, email, password_hash, display_name, is_demo, is_infra_admin)
             VALUES ($1, $2, $3, $4, TRUE, $5)
             ON CONFLICT (user_id) DO NOTHING`,
            [userId, spec.email, demoHash, spec.displayName, Boolean(spec.isInfraAdmin)]
          );

          if (spec.profileId !== 'admin') {
            await client.query(
              `INSERT INTO finos_workspaces (workspace_id, name, workspace_type, owner_user_id, linked_profile_id, is_demo)
               VALUES ($1, $2, $3, $4, $5, TRUE)
               ON CONFLICT (workspace_id) DO NOTHING`,
              [wsId, `${spec.displayName} Workspace`, spec.workspaceType, userId, spec.profileId]
            );
            await client.query(
              `INSERT INTO finos_workspace_memberships (membership_id, workspace_id, user_id, role, permissions, status)
               VALUES ($1, $2, $3, $4, '[]'::jsonb, 'active')
               ON CONFLICT (workspace_id, user_id) DO NOTHING`,
              [`mem_demo_${spec.profileId}`, wsId, userId, spec.role]
            );
            await client.query(
              `UPDATE finos_profiles SET owner_user_id = COALESCE(owner_user_id, $1), workspace_id = COALESCE(workspace_id, $2), is_demo = TRUE
               WHERE profile_id = $3`,
              [userId, wsId, spec.profileId]
            );
          }

          if (spec.extraProfiles) {
            for (const ep of spec.extraProfiles) {
              await client.query(
                `INSERT INTO finos_workspace_memberships (membership_id, workspace_id, user_id, role, permissions, status)
                 VALUES ($1, $2, $3, $4, '[]'::jsonb, 'active')
                 ON CONFLICT (workspace_id, user_id) DO NOTHING`,
                [`mem_demo_${spec.profileId}_${ep}`, `ws_demo_${ep}`, userId, spec.role]
              );
            }
          }
        }
      },
      { userId: 'system', authorizedProfileIds: [], rlsMode: 'system_admin' }
    );
    this.initialized = true;
  }

  async logSecurityEvent({
    correlationId = 'req_sys',
    userId = null,
    sessionId = null,
    eventType,
    resourceType = null,
    resourceId = null,
    workspaceId = null,
    outcome,
    detail = {}
  }) {
    const entry = {
      correlationId,
      userId,
      sessionId,
      eventType,
      resourceType,
      resourceId,
      workspaceId,
      outcome,
      detail,
      createdAt: new Date().toISOString()
    };
    if (!this.pool) {
      this.memAuditLogs.unshift(entry);
      if (this.memAuditLogs.length > 500) this.memAuditLogs.pop();
      return;
    }
    try {
      await withRlsTransaction(
        this.pool,
        async (client) => {
          await client.query(
            `INSERT INTO finos_security_audit_logs
               (correlation_id, user_id, session_id, event_type, resource_type, resource_id, workspace_id, outcome, detail)
             VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9::jsonb)`,
            [
              correlationId,
              userId,
              sessionId,
              eventType,
              resourceType,
              resourceId,
              workspaceId,
              outcome,
              JSON.stringify(detail)
            ]
          );
        },
        { userId: 'system', authorizedProfileIds: [], rlsMode: 'system_admin' }
      );
    } catch (_err) {
      // Never crash caller on audit write failure
    }
  }

  async listSecurityLogs(limit = 40) {
    if (!this.pool) {
      return this.memAuditLogs.slice(0, limit);
    }
    return withRlsTransaction(
      this.pool,
      async (client) => {
        const res = await client.query(
          `SELECT audit_id, correlation_id, user_id, session_id, event_type, resource_type, resource_id, workspace_id, outcome, detail, created_at
           FROM finos_security_audit_logs
           ORDER BY created_at DESC
           LIMIT $1`,
          [limit]
        );
        return res.rows;
      },
      { userId: 'system', authorizedProfileIds: [], rlsMode: 'system_admin' }
    );
  }

  async registerUser({ email, password, displayName, occupation = 'FinOS Member', ageGroup = 'above_18', workspaceType = 'personal', correlationId = 'req_reg' }) {
    await this.init();
    const cleanEmail = String(email).trim().toLowerCase();
    const passwordHash = await argon2.hash(String(password), ARGON2_OPTIONS);
    const userId = `usr_${crypto.randomBytes(8).toString('hex')}`;
    const profileId = `p_${crypto.randomBytes(6).toString('hex')}`;
    const workspaceId = `ws_${crypto.randomBytes(6).toString('hex')}`;
    const role = workspaceType === 'business' ? 'business_owner' : workspaceType === 'family' ? 'family_admin' : 'individual_owner';

    const newProfileObj = {
      profileId,
      displayName: displayName.trim(),
      subtitle: `${workspaceType} financial workspace`,
      identity: {
        persona: workspaceType === 'business' ? 'business' : 'professional',
        roles: [role],
        ageGroup: ageGroup === 'below_18' ? 'below_18' : 'above_18',
        controlMode: ageGroup === 'below_18' ? 'parental_controlled' : 'own_controlled',
        occupation,
        responsibilities: [],
        enabledSpaces: { personal: true, family: workspaceType === 'family', business: workspaceType === 'business', investments: true }
      },
      familyMembers: [],
      permissions: ROLE_PERMISSIONS[role] || [],
      intent: { goals: [], priorities: [], pinnedFeatures: [], dismissedFeatures: [] },
      financialSnapshot: {
        balancePaise: toPaise(25000),
        updatedAt: new Date().toISOString(),
        transactions: [
          normalizeTransaction(
            {
              txnId: `TXN-INIT-${Date.now().toString(36)}`,
              amountPaise: toPaise(25000),
              type: 'credit',
              status: 'successful',
              paymentSource: 'finos',
              category: 'Opening Balance',
              entityId: 'personal',
              timestamp: new Date().toISOString(),
              merchant: { name: 'Initial Opening Deposit', upiId: 'opening@finos' }
            },
            { profileId }
          )
        ],
        modules: {}
      }
    };

    if (!this.pool) {
      if (this.memUsersByEmail.has(cleanEmail)) {
        const err = new Error('Email already registered');
        err.statusCode = 409;
        throw err;
      }
      const user = { userId, email: cleanEmail, passwordHash, displayName: displayName.trim(), isDemo: false, isInfraAdmin: false };
      this.memUsers.set(userId, user);
      this.memUsersByEmail.set(cleanEmail, user);
      this.memWorkspaces.set(workspaceId, {
        workspaceId,
        name: `${displayName.trim()}'s ${workspaceType} workspace`,
        workspaceType,
        ownerUserId: userId,
        linkedProfileId: profileId,
        isDemo: false
      });
      this.memMemberships.push({
        membershipId: `mem_${crypto.randomBytes(6).toString('hex')}`,
        workspaceId,
        userId,
        role,
        permissions: [],
        status: 'active'
      });
      if (this.profileRepo?.profiles) {
        this.profileRepo.profiles[profileId] = newProfileObj;
      }
    } else {
      await withRlsTransaction(
        this.pool,
        async (client) => {
          const exists = await client.query('SELECT 1 FROM finos_users WHERE email = $1', [cleanEmail]);
          if (exists.rowCount > 0) {
            const err = new Error('Email already registered');
            err.statusCode = 409;
            throw err;
          }
          await client.query(
            `INSERT INTO finos_users (user_id, email, password_hash, display_name, is_demo, is_infra_admin)
             VALUES ($1, $2, $3, $4, FALSE, FALSE)`,
            [userId, cleanEmail, passwordHash, displayName.trim()]
          );
          await client.query(
            `INSERT INTO finos_workspaces (workspace_id, name, workspace_type, owner_user_id, linked_profile_id, is_demo)
             VALUES ($1, $2, $3, $4, $5, FALSE)`,
            [workspaceId, `${displayName.trim()}'s ${workspaceType} workspace`, workspaceType, userId, profileId]
          );
          await client.query(
            `INSERT INTO finos_workspace_memberships (membership_id, workspace_id, user_id, role, permissions, status)
             VALUES ($1, $2, $3, $4, '[]'::jsonb, 'active')`,
            [`mem_${crypto.randomBytes(6).toString('hex')}`, workspaceId, userId, role]
          );
          await client.query(
            `INSERT INTO finos_profiles
               (profile_id, display_name, subtitle, identity, permissions, intent, balance_paise, modules, family_members, last_ranked_order, owner_user_id, workspace_id, is_demo)
             VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,FALSE)`,
            [
              profileId,
              newProfileObj.displayName,
              newProfileObj.subtitle,
              JSON.stringify(newProfileObj.identity),
              JSON.stringify(newProfileObj.permissions),
              JSON.stringify(newProfileObj.intent),
              newProfileObj.financialSnapshot.balancePaise,
              JSON.stringify(newProfileObj.financialSnapshot.modules),
              JSON.stringify([]),
              JSON.stringify([]),
              userId,
              workspaceId
            ]
          );
        },
        { userId: 'system', authorizedProfileIds: [], rlsMode: 'system_admin' }
      );
    }

    const session = await this.createSession(userId, workspaceId);
    await this.logSecurityEvent({
      correlationId,
      userId,
      sessionId: session.sessionId,
      eventType: 'auth_register_success',
      resourceType: 'user',
      resourceId: userId,
      workspaceId,
      outcome: 'success'
    });
    const context = await this.verifySession(session.rawToken);
    return { ...session, context };
  }

  async loginUser({ email, password, correlationId = 'req_login' }) {
    await this.init();
    const cleanEmail = String(email || '').trim().toLowerCase();
    let user = null;

    if (!this.pool) {
      user = this.memUsersByEmail.get(cleanEmail) || null;
    } else {
      user = await withRlsTransaction(
        this.pool,
        async (client) => {
          const res = await client.query(
            'SELECT user_id, email, password_hash, display_name, is_demo, is_infra_admin FROM finos_users WHERE email = $1',
            [cleanEmail]
          );
          if (res.rowCount === 0) return null;
          const r = res.rows[0];
          return {
            userId: r.user_id,
            email: r.email,
            passwordHash: r.password_hash,
            displayName: r.display_name,
            isDemo: r.is_demo,
            isInfraAdmin: r.is_infra_admin
          };
        },
        { userId: 'system', authorizedProfileIds: [], rlsMode: 'system_admin' }
      );
    }

    if (!user) {
      await this.logSecurityEvent({
        correlationId,
        eventType: 'auth_login_failure',
        outcome: 'failure',
        detail: { reason: 'user_not_found' }
      });
      return null;
    }

    const valid = await argon2.verify(user.passwordHash, String(password || ''));
    if (!valid) {
      await this.logSecurityEvent({
        correlationId,
        userId: user.userId,
        eventType: 'auth_login_failure',
        outcome: 'failure',
        detail: { reason: 'invalid_password' }
      });
      return null;
    }

    const session = await this.createSession(user.userId);
    await this.logSecurityEvent({
      correlationId,
      userId: user.userId,
      sessionId: session.sessionId,
      eventType: 'auth_login_success',
      outcome: 'success'
    });
    const context = await this.verifySession(session.rawToken);
    return { ...session, context };
  }

  async demoLogin(profileId, correlationId = 'req_demo') {
    await this.init();
    if (this.env.NODE_ENV === 'production' && this.env.ENABLE_DEMO_AUTH !== 'true') {
      const err = new Error('Demo login is disabled in production');
      err.statusCode = 403;
      throw err;
    }
    const spec = DEMO_SEED_SPECS.find((s) => s.profileId === profileId);
    if (!spec) {
      const err = new Error(`Unknown demo profile: ${profileId}`);
      err.statusCode = 404;
      throw err;
    }
    const userId = `usr_demo_${spec.profileId}`;
    const wsId = spec.profileId === 'admin' ? null : `ws_demo_${spec.profileId}`;
    const session = await this.createSession(userId, wsId);
    await this.logSecurityEvent({
      correlationId,
      userId,
      sessionId: session.sessionId,
      eventType: 'auth_demo_login',
      workspaceId: wsId,
      outcome: 'success',
      detail: { demoProfileId: profileId }
    });
    const context = await this.verifySession(session.rawToken);
    return { ...session, context };
  }

  async createSession(userId, activeWorkspaceId = null, ttlMs = this.sessionTtlMs) {
    const sessionId = `sess_${crypto.randomBytes(12).toString('hex')}`;
    const rawToken = randomToken();
    const tokenHash = sha256(rawToken);
    const csrfToken = randomToken().slice(0, 32);
    const expiresAt = new Date(Date.now() + ttlMs);

    if (!this.pool) {
      this.memSessions.set(tokenHash, {
        sessionId,
        userId,
        tokenHash,
        csrfToken,
        activeWorkspaceId,
        expiresAt,
        revokedAt: null
      });
    } else {
      await withRlsTransaction(
        this.pool,
        async (client) => {
          await client.query(
            `INSERT INTO finos_sessions (session_id, user_id, token_hash, csrf_token, active_workspace_id, expires_at)
             VALUES ($1, $2, $3, $4, $5, $6)`,
            [sessionId, userId, tokenHash, csrfToken, activeWorkspaceId, expiresAt.toISOString()]
          );
        },
        { userId: 'system', authorizedProfileIds: [], rlsMode: 'system_admin' }
      );
    }

    return { sessionId, rawToken, csrfToken, expiresAt: expiresAt.toISOString() };
  }

  async verifySession(rawToken) {
    if (!rawToken) return null;
    await this.init();
    const tokenHash = sha256(rawToken);

    if (!this.pool) {
      const s = this.memSessions.get(tokenHash);
      if (!s || s.revokedAt || new Date(s.expiresAt).getTime() <= Date.now()) return null;
      const user = this.memUsers.get(s.userId);
      if (!user) return null;
      const memberships = this.memMemberships
        .filter((m) => m.userId === user.userId && m.status === 'active')
        .map((m) => ({
          ...m,
          workspace: this.memWorkspaces.get(m.workspaceId) || null
        }))
        .filter((m) => !user.isDemo || m.workspace?.isDemo === true);

      const authorizedProfileIds = [
        ...new Set(memberships.map((m) => m.workspace?.linkedProfileId).filter(Boolean))
      ];
      const roles = memberships.map((m) => m.role);
      if (user.isInfraAdmin) roles.push('infra_admin');
      const permissions = getPermissionsForRoles(
        roles,
        memberships.flatMap((m) => m.permissions || [])
      );
      return {
        userId: user.userId,
        email: user.email,
        displayName: user.displayName,
        isDemo: user.isDemo,
        isInfraAdmin: user.isInfraAdmin,
        sessionId: s.sessionId,
        csrfToken: s.csrfToken,
        activeWorkspaceId: s.activeWorkspaceId || memberships[0]?.workspaceId || null,
        memberships,
        authorizedProfileIds,
        roles: [...new Set(roles)],
        permissions
      };
    }

    return withRlsTransaction(
      this.pool,
      async (client) => {
        const sRes = await client.query(
          `SELECT s.session_id, s.user_id, s.csrf_token, s.active_workspace_id, s.expires_at, s.revoked_at,
                  u.email, u.display_name, u.is_demo, u.is_infra_admin
           FROM finos_sessions s
           JOIN finos_users u ON u.user_id = s.user_id
           WHERE s.token_hash = $1`,
          [tokenHash]
        );
        if (sRes.rowCount === 0) return null;
        const row = sRes.rows[0];
        if (row.revoked_at || new Date(row.expires_at).getTime() <= Date.now()) return null;

        const mRes = await client.query(
          `SELECT m.membership_id, m.workspace_id, m.role, m.permissions, m.status,
                  w.name AS workspace_name, w.workspace_type, w.linked_profile_id, w.is_demo AS ws_is_demo
           FROM finos_workspace_memberships m
           JOIN finos_workspaces w ON w.workspace_id = m.workspace_id
           WHERE m.user_id = $1 AND m.status = 'active'`,
          [row.user_id]
        );

        const memberships = mRes.rows
          .filter((m) => !row.is_demo || m.ws_is_demo === true)
          .map((m) => ({
            membershipId: m.membership_id,
            workspaceId: m.workspace_id,
            role: m.role,
            permissions: Array.isArray(m.permissions) ? m.permissions : [],
            status: m.status,
            workspace: {
              workspaceId: m.workspace_id,
              name: m.workspace_name,
              workspaceType: m.workspace_type,
              linkedProfileId: m.linked_profile_id,
              isDemo: m.ws_is_demo
            }
          }));

        const authorizedProfileIds = [
          ...new Set(memberships.map((m) => m.workspace.linkedProfileId).filter(Boolean))
        ];
        const roles = memberships.map((m) => m.role);
        if (row.is_infra_admin) roles.push('infra_admin');
        const permissions = getPermissionsForRoles(
          roles,
          memberships.flatMap((m) => m.permissions)
        );

        return {
          userId: row.user_id,
          email: row.email,
          displayName: row.display_name,
          isDemo: row.is_demo,
          isInfraAdmin: row.is_infra_admin,
          sessionId: row.session_id,
          csrfToken: row.csrf_token,
          activeWorkspaceId: row.active_workspace_id || memberships[0]?.workspaceId || null,
          memberships,
          authorizedProfileIds,
          roles: [...new Set(roles)],
          permissions
        };
      },
      { userId: 'system', authorizedProfileIds: [], rlsMode: 'system_admin' }
    );
  }

  async revokeSession(rawToken, correlationId = 'req_logout') {
    if (!rawToken) return;
    const tokenHash = sha256(rawToken);
    let userId = null;
    let sessionId = null;

    if (!this.pool) {
      const s = this.memSessions.get(tokenHash);
      if (s) {
        s.revokedAt = new Date();
        userId = s.userId;
        sessionId = s.sessionId;
      }
    } else {
      const row = await withRlsTransaction(
        this.pool,
        async (client) => {
          const res = await client.query(
            `UPDATE finos_sessions SET revoked_at = NOW()
             WHERE token_hash = $1 AND revoked_at IS NULL
             RETURNING session_id, user_id`,
            [tokenHash]
          );
          return res.rows[0] || null;
        },
        { userId: 'system', authorizedProfileIds: [], rlsMode: 'system_admin' }
      );
      if (row) {
        userId = row.user_id;
        sessionId = row.session_id;
      }
    }

    if (userId) {
      await this.logSecurityEvent({
        correlationId,
        userId,
        sessionId,
        eventType: 'session_revoked',
        outcome: 'success'
      });
    }
  }

  async addOrUpdateWorkspaceMember({ actorContext, workspaceId, targetEmail, role, correlationId = 'req_mem' }) {
    const allowedAssignRoles = new Set([
      'family_admin',
      'parent_guardian',
      'dependent',
      'business_admin',
      'business_accountant',
      'business_employee'
    ]);
    if (!allowedAssignRoles.has(role)) {
      const err = new Error(`Invalid or restricted role assignment: ${role}`);
      err.statusCode = 403;
      throw err;
    }

    const cleanEmail = String(targetEmail).trim().toLowerCase();
    if (!this.pool) {
      const targetUser = this.memUsersByEmail.get(cleanEmail);
      if (!targetUser) {
        const err = new Error('Target user not found');
        err.statusCode = 404;
        throw err;
      }
      if (targetUser.userId === actorContext.userId) {
        const err = new Error('Cannot alter or self-promote own role');
        err.statusCode = 403;
        throw err;
      }
      const existing = this.memMemberships.find(
        (m) => m.workspaceId === workspaceId && m.userId === targetUser.userId
      );
      if (existing) {
        existing.role = role;
        existing.status = 'active';
      } else {
        this.memMemberships.push({
          membershipId: `mem_${crypto.randomBytes(6).toString('hex')}`,
          workspaceId,
          userId: targetUser.userId,
          role,
          permissions: [],
          status: 'active'
        });
      }
      await this.logSecurityEvent({
        correlationId,
        userId: actorContext.userId,
        sessionId: actorContext.sessionId,
        eventType: 'membership_changed',
        workspaceId,
        resourceId: targetUser.userId,
        outcome: 'success',
        detail: { role }
      });
      return { workspaceId, userId: targetUser.userId, email: cleanEmail, role, status: 'active' };
    }

    return withRlsTransaction(
      this.pool,
      async (client) => {
        const uRes = await client.query('SELECT user_id FROM finos_users WHERE email = $1', [cleanEmail]);
        if (uRes.rowCount === 0) {
          const err = new Error('Target user not found');
          err.statusCode = 404;
          throw err;
        }
        const targetUserId = uRes.rows[0].user_id;
        if (targetUserId === actorContext.userId) {
          const err = new Error('Cannot alter or self-promote own role');
          err.statusCode = 403;
          throw err;
        }
        await client.query(
          `INSERT INTO finos_workspace_memberships (membership_id, workspace_id, user_id, role, permissions, status)
           VALUES ($1, $2, $3, $4, '[]'::jsonb, 'active')
           ON CONFLICT (workspace_id, user_id) DO UPDATE SET role = EXCLUDED.role, status = 'active', updated_at = NOW()`,
          [`mem_${crypto.randomBytes(6).toString('hex')}`, workspaceId, targetUserId, role]
        );
        await this.logSecurityEvent({
          correlationId,
          userId: actorContext.userId,
          sessionId: actorContext.sessionId,
          eventType: 'membership_changed',
          workspaceId,
          resourceId: targetUserId,
          outcome: 'success',
          detail: { role }
        });
        return { workspaceId, userId: targetUserId, email: cleanEmail, role, status: 'active' };
      },
      { userId: 'system', authorizedProfileIds: [], rlsMode: 'system_admin' }
    );
  }

  async revokeWorkspaceMember({ actorContext, workspaceId, targetUserId, correlationId = 'req_mem_rev' }) {
    if (!this.pool) {
      const m = this.memMemberships.find((x) => x.workspaceId === workspaceId && x.userId === targetUserId);
      if (m) m.status = 'revoked';
    } else {
      await withRlsTransaction(
        this.pool,
        async (client) => {
          await client.query(
            `UPDATE finos_workspace_memberships SET status = 'revoked', updated_at = NOW()
             WHERE workspace_id = $1 AND user_id = $2`,
            [workspaceId, targetUserId]
          );
        },
        { userId: 'system', authorizedProfileIds: [], rlsMode: 'system_admin' }
      );
    }
    await this.logSecurityEvent({
      correlationId,
      userId: actorContext.userId,
      sessionId: actorContext.sessionId,
      eventType: 'membership_revoked',
      workspaceId,
      resourceId: targetUserId,
      outcome: 'success'
    });
    return { workspaceId, userId: targetUserId, status: 'revoked' };
  }

  async listWorkspaceMembers(workspaceId) {
    if (!this.pool) {
      return this.memMemberships
        .filter((m) => m.workspaceId === workspaceId && m.status === 'active')
        .map((m) => {
          const u = this.memUsers.get(m.userId);
          return { userId: m.userId, email: u?.email, displayName: u?.displayName, role: m.role, status: m.status };
        });
    }
    return withRlsTransaction(
      this.pool,
      async (client) => {
        const res = await client.query(
          `SELECT m.user_id, u.email, u.display_name, m.role, m.status
           FROM finos_workspace_memberships m
           JOIN finos_users u ON u.user_id = m.user_id
           WHERE m.workspace_id = $1 AND m.status = 'active'
           ORDER BY m.created_at ASC`,
          [workspaceId]
        );
        return res.rows.map((r) => ({
          userId: r.user_id,
          email: r.email,
          displayName: r.display_name,
          role: r.role,
          status: r.status
        }));
      },
      { userId: 'system', authorizedProfileIds: [], rlsMode: 'system_admin' }
    );
  }
}
