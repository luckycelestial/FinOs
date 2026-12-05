import crypto from 'node:crypto';
import { createKmsProvider } from './kmsProvider.js';
import { withRlsTransaction } from './rlsContext.js';

export class KeyManager {
  constructor({ pool = null, kmsProvider = null, authService = null, ttlMs = 300_000, maxCache = 200 } = {}) {
    this.pool = pool;
    this.kms = kmsProvider || createKmsProvider();
    this.authService = authService;
    this.ttlMs = ttlMs;
    this.maxCache = maxCache;
    this.dekCache = new Map(); // keyId:version -> { dekBuffer, expiresAt }
    this.memKeys = []; // in-memory fallback when pool is null
  }

  _cacheSet(cacheKey, dekBuffer) {
    if (this.dekCache.size >= this.maxCache) {
      const oldest = this.dekCache.keys().next().value;
      if (oldest) this.dekCache.delete(oldest);
    }
    this.dekCache.set(cacheKey, {
      dekBuffer,
      expiresAt: Date.now() + this.ttlMs
    });
  }

  _cacheGet(cacheKey) {
    const entry = this.dekCache.get(cacheKey);
    if (!entry) return null;
    if (entry.expiresAt <= Date.now()) {
      this.dekCache.delete(cacheKey);
      return null;
    }
    return entry.dekBuffer;
  }

  clearCacheForWorkspace(workspaceId) {
    for (const k of [...this.dekCache.keys()]) {
      if (k.includes(`dek_${workspaceId}_`) || k.startsWith(`${workspaceId}:`)) {
        this.dekCache.delete(k);
      }
    }
  }

  async _audit(eventType, workspaceId, keyId, detail = {}) {
    if (this.authService) {
      await this.authService.logSecurityEvent({
        eventType,
        resourceType: 'encryption_key',
        resourceId: keyId,
        workspaceId,
        outcome: 'success',
        detail
      });
    }
  }

  async getOrCreateActiveDek(workspaceId) {
    if (!this.pool) {
      let rec = this.memKeys.find((k) => k.workspaceId === workspaceId && k.status === 'active');
      if (!rec) {
        const dekBuffer = crypto.randomBytes(32);
        const version = 1;
        const keyId = `dek_${workspaceId}_v${version}`;
        const { kekVersion, wrappedDek } = await this.kms.wrapDek(dekBuffer, workspaceId);
        rec = { keyId, workspaceId, version, kekVersion, wrappedDek, status: 'active', createdAt: new Date().toISOString() };
        this.memKeys.push(rec);
        this._cacheSet(`${keyId}:${version}`, dekBuffer);
        await this._audit('dek_created', workspaceId, keyId, { version, kekVersion });
        return { keyId, version, dekBuffer, kekVersion };
      }
      const cached = this._cacheGet(`${rec.keyId}:${rec.version}`);
      if (cached) return { keyId: rec.keyId, version: rec.version, dekBuffer: cached, kekVersion: rec.kekVersion };
      const dekBuffer = await this.kms.unwrapDek(rec.wrappedDek, workspaceId, rec.kekVersion);
      this._cacheSet(`${rec.keyId}:${rec.version}`, dekBuffer);
      return { keyId: rec.keyId, version: rec.version, dekBuffer, kekVersion: rec.kekVersion };
    }

    return withRlsTransaction(
      this.pool,
      async (client) => {
        const res = await client.query(
          `SELECT key_id, key_version, kek_version, wrapped_dek
           FROM finos_encryption_keys
           WHERE workspace_id = $1 AND status = 'active'
           ORDER BY key_version DESC LIMIT 1`,
          [workspaceId]
        );
        if (res.rowCount > 0) {
          const r = res.rows[0];
          const cached = this._cacheGet(`${r.key_id}:${r.key_version}`);
          if (cached) return { keyId: r.key_id, version: Number(r.key_version), dekBuffer: cached, kekVersion: r.kek_version };
          const dekBuffer = await this.kms.unwrapDek(r.wrapped_dek, workspaceId, r.kek_version);
          this._cacheSet(`${r.key_id}:${r.key_version}`, dekBuffer);
          return { keyId: r.key_id, version: Number(r.key_version), dekBuffer, kekVersion: r.kek_version };
        }

        const dekBuffer = crypto.randomBytes(32);
        const version = 1;
        const keyId = `dek_${workspaceId}_v${version}`;
        const { kekVersion, wrappedDek } = await this.kms.wrapDek(dekBuffer, workspaceId);
        await client.query(
          `INSERT INTO finos_encryption_keys (key_id, workspace_id, key_version, kek_version, wrapped_dek, status)
           VALUES ($1, $2, $3, $4, $5, 'active')`,
          [keyId, workspaceId, version, kekVersion, wrappedDek]
        );
        this._cacheSet(`${keyId}:${version}`, dekBuffer);
        await this._audit('dek_created', workspaceId, keyId, { version, kekVersion });
        return { keyId, version, dekBuffer, kekVersion };
      },
      { userId: 'system', authorizedProfileIds: [], rlsMode: 'system_admin' }
    );
  }

  async getDekByKeyId(keyId, version) {
    const cacheKey = `${keyId}:${version}`;
    const cached = this._cacheGet(cacheKey);
    if (cached) return cached;

    if (!this.pool) {
      const rec = this.memKeys.find((k) => k.keyId === keyId && Number(k.version) === Number(version));
      if (!rec) throw new Error(`Key not found: ${keyId} v${version}`);
      if (rec.status === 'revoked') throw new Error(`Key is revoked: ${keyId}`);
      const dekBuffer = await this.kms.unwrapDek(rec.wrappedDek, rec.workspaceId, rec.kekVersion);
      this._cacheSet(cacheKey, dekBuffer);
      return dekBuffer;
    }

    return withRlsTransaction(
      this.pool,
      async (client) => {
        const res = await client.query(
          `SELECT workspace_id, kek_version, wrapped_dek, status
           FROM finos_encryption_keys
           WHERE key_id = $1 AND key_version = $2`,
          [keyId, version]
        );
        if (res.rowCount === 0) throw new Error(`Key not found: ${keyId} v${version}`);
        const r = res.rows[0];
        if (r.status === 'revoked') throw new Error(`Key is revoked: ${keyId}`);
        const dekBuffer = await this.kms.unwrapDek(r.wrapped_dek, r.workspace_id, r.kek_version);
        this._cacheSet(cacheKey, dekBuffer);
        return dekBuffer;
      },
      { userId: 'system', authorizedProfileIds: [], rlsMode: 'system_admin' }
    );
  }

  async rotateWorkspaceDek(workspaceId) {
    const newDekBuffer = crypto.randomBytes(32);

    if (!this.pool) {
      const prev = this.memKeys.filter((k) => k.workspaceId === workspaceId);
      const nextVersion = prev.reduce((m, k) => Math.max(m, k.version), 0) + 1;
      for (const k of prev) {
        if (k.status === 'active') k.status = 'retired';
      }
      const keyId = `dek_${workspaceId}_v${nextVersion}`;
      const { kekVersion, wrappedDek } = await this.kms.wrapDek(newDekBuffer, workspaceId);
      this.memKeys.push({ keyId, workspaceId, version: nextVersion, kekVersion, wrappedDek, status: 'active', createdAt: new Date().toISOString() });
      this._cacheSet(`${keyId}:${nextVersion}`, newDekBuffer);
      await this._audit('dek_rotated', workspaceId, keyId, { nextVersion, kekVersion });
      return { keyId, version: nextVersion, kekVersion, dekBuffer: newDekBuffer };
    }

    return withRlsTransaction(
      this.pool,
      async (client) => {
        const maxRes = await client.query(
          'SELECT COALESCE(MAX(key_version), 0)::int AS max_ver FROM finos_encryption_keys WHERE workspace_id = $1',
          [workspaceId]
        );
        const nextVersion = (maxRes.rows[0]?.max_ver || 0) + 1;
        await client.query(
          `UPDATE finos_encryption_keys SET status = 'retired', rotated_at = NOW()
           WHERE workspace_id = $1 AND status = 'active'`,
          [workspaceId]
        );
        const keyId = `dek_${workspaceId}_v${nextVersion}`;
        const { kekVersion, wrappedDek } = await this.kms.wrapDek(newDekBuffer, workspaceId);
        await client.query(
          `INSERT INTO finos_encryption_keys (key_id, workspace_id, key_version, kek_version, wrapped_dek, status)
           VALUES ($1, $2, $3, $4, $5, 'active')`,
          [keyId, workspaceId, nextVersion, kekVersion, wrappedDek]
        );
        this._cacheSet(`${keyId}:${nextVersion}`, newDekBuffer);
        await this._audit('dek_rotated', workspaceId, keyId, { nextVersion, kekVersion });
        return { keyId, version: nextVersion, kekVersion, dekBuffer: newDekBuffer };
      },
      { userId: 'system', authorizedProfileIds: [], rlsMode: 'system_admin' }
    );
  }

  async rewrapDeksForKekRotation(newKekVersion) {
    let rewrappedCount = 0;
    if (!this.pool) {
      for (const k of this.memKeys) {
        if (k.status === 'revoked') continue;
        const plainDek = await this.kms.unwrapDek(k.wrappedDek, k.workspaceId, k.kekVersion);
        const { wrappedDek } = await this.kms.wrapDek(plainDek, k.workspaceId, newKekVersion);
        k.wrappedDek = wrappedDek;
        k.kekVersion = newKekVersion;
        rewrappedCount += 1;
      }
      this.kms.setActiveKekVersion?.(newKekVersion);
      await this._audit('kek_rotated', 'system', newKekVersion, { rewrappedCount });
      return { newKekVersion, rewrappedCount };
    }

    await withRlsTransaction(
      this.pool,
      async (client) => {
        const rows = (
          await client.query(
            `SELECT key_id, workspace_id, kek_version, wrapped_dek FROM finos_encryption_keys WHERE status <> 'revoked'`
          )
        ).rows;
        for (const r of rows) {
          const plainDek = await this.kms.unwrapDek(r.wrapped_dek, r.workspace_id, r.kek_version);
          const { wrappedDek } = await this.kms.wrapDek(plainDek, r.workspace_id, newKekVersion);
          await client.query(
            `UPDATE finos_encryption_keys SET wrapped_dek = $1, kek_version = $2 WHERE key_id = $3`,
            [wrappedDek, newKekVersion, r.key_id]
          );
          rewrappedCount += 1;
        }
      },
      { userId: 'system', authorizedProfileIds: [], rlsMode: 'system_admin' }
    );
    this.kms.setActiveKekVersion?.(newKekVersion);
    await this._audit('kek_rotated', 'system', newKekVersion, { rewrappedCount });
    return { newKekVersion, rewrappedCount };
  }

  async revokeKey(keyId) {
    for (const k of [...this.dekCache.keys()]) {
      if (k.startsWith(`${keyId}:`)) this.dekCache.delete(k);
    }
    if (!this.pool) {
      const rec = this.memKeys.find((k) => k.keyId === keyId);
      if (rec) rec.status = 'revoked';
      await this._audit('dek_revoked', rec?.workspaceId || null, keyId, {});
      return { keyId, status: 'revoked' };
    }
    await withRlsTransaction(
      this.pool,
      async (client) => {
        await client.query(`UPDATE finos_encryption_keys SET status = 'revoked' WHERE key_id = $1`, [keyId]);
      },
      { userId: 'system', authorizedProfileIds: [], rlsMode: 'system_admin' }
    );
    await this._audit('dek_revoked', null, keyId, {});
    return { keyId, status: 'revoked' };
  }

  async getKeyInventory() {
    if (!this.pool) {
      return {
        kmsProvider: this.kms.providerType,
        activeKekVersion: this.kms.activeKekVersion,
        keys: this.memKeys.map((k) => ({
          keyId: k.keyId,
          workspaceId: k.workspaceId,
          version: k.version,
          kekVersion: k.kekVersion,
          status: k.status,
          createdAt: k.createdAt
        }))
      };
    }
    const rows = await withRlsTransaction(
      this.pool,
      async (client) =>
        (
          await client.query(
            'SELECT key_id, workspace_id, key_version, kek_version, status, created_at, rotated_at FROM finos_encryption_keys ORDER BY created_at DESC'
          )
        ).rows,
      { userId: 'system', authorizedProfileIds: [], rlsMode: 'system_admin' }
    );
    return {
      kmsProvider: this.kms.providerType,
      activeKekVersion: this.kms.activeKekVersion,
      keys: rows.map((r) => ({
        keyId: r.key_id,
        workspaceId: r.workspace_id,
        version: Number(r.key_version),
        kekVersion: r.kek_version,
        status: r.status,
        createdAt: r.created_at,
        rotatedAt: r.rotated_at
      }))
    };
  }
}
