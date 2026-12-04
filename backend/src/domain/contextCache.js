/**
 * P1: Two-Tier Cached Financial Context Manager (In-Memory LRU + PostgreSQL cache table).
 * Avoids recalculating 4-dimension context & ranking on every dashboard read.
 */

export class ContextCacheManager {
  constructor({ maxEntries = 200, ttlMs = 60_000 } = {}) {
    this.maxEntries = maxEntries;
    this.ttlMs = ttlMs;
    this.memory = new Map();
    this.hits = 0;
    this.misses = 0;
  }

  async get(profileId, configVersion, pgRepo = null) {
    const key = `${profileId}:${configVersion}`;
    const mem = this.memory.get(key);
    if (mem && mem.expiresAt > Date.now()) {
      this.hits += 1;
      return { payload: mem.payload, cacheTier: 'memory' };
    }
    if (mem) this.memory.delete(key);

    if (pgRepo && typeof pgRepo.getContextCache === 'function') {
      const dbCached = await pgRepo.getContextCache(profileId, configVersion);
      if (dbCached) {
        this.hits += 1;
        this.setMemory(key, dbCached);
        return { payload: dbCached, cacheTier: 'postgresql' };
      }
    }

    this.misses += 1;
    return null;
  }

  setMemory(key, payload) {
    if (this.memory.size >= this.maxEntries) {
      const oldestKey = this.memory.keys().next().value;
      if (oldestKey) this.memory.delete(oldestKey);
    }
    this.memory.set(key, { payload, expiresAt: Date.now() + this.ttlMs });
  }

  async set(profileId, configVersion, payload, pgRepo = null) {
    const key = `${profileId}:${configVersion}`;
    this.setMemory(key, payload);
    if (pgRepo && typeof pgRepo.setContextCache === 'function') {
      await pgRepo.setContextCache(profileId, configVersion, payload, Math.round(this.ttlMs / 1000));
    }
  }

  async invalidate(profileId, pgRepo = null) {
    for (const k of [...this.memory.keys()]) {
      if (k.startsWith(`${profileId}:`)) {
        this.memory.delete(k);
      }
    }
    if (pgRepo && typeof pgRepo.invalidateContextCache === 'function') {
      await pgRepo.invalidateContextCache(profileId);
    }
  }

  stats() {
    return {
      entries: this.memory.size,
      hits: this.hits,
      misses: this.misses
    };
  }
}
