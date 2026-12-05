// PostgreSQL Persistent Repository (Supabase Docker Container)
// Implements ProfileRepository & EventRepository interfaces seamlessly.

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import pg from 'pg';
import { ProfileRepository } from './profileRepository.js';
import { EventRepository } from './eventRepository.js';
import { InMemoryDemoRepository } from './demoDataRepository.js';
import { normalizeApprovalExpiry } from '../domain/approvalService.js';
import { normalizeTransaction } from '../domain/transactionService.js';

const { Pool } = pg;
const __dirname = path.dirname(fileURLToPath(import.meta.url));
const SCHEMA_SQL_PATH = path.resolve(__dirname, '../db/schema.sql');

function mapTxnRow(row) {
  return normalizeTransaction(
    {
      txnId: row.txn_id,
      profileId: row.profile_id,
      entityId: row.entity_id,
      entityType: row.entity_id,
      bankAccountId: row.bank_account_id,
      bankAccountLabel: row.bank_account_label,
      paymentSource: row.payment_source,
      type: row.type,
      amountPaise: Number(row.amount_paise),
      currency: row.currency,
      merchant: row.merchant,
      category: row.category,
      subcategory: row.subcategory,
      note: row.note,
      timestamp: new Date(row.timestamp).toISOString(),
      status: row.status,
      statusHistory: row.status_history,
      utr: row.utr,
      paymentMethod: row.payment_method,
      idempotencyKey: row.idempotency_key,
      originalTxnId: row.original_txn_id,
      refundedByTxnId: row.refunded_by_txn_id,
      ingestionSource: row.ingestion_source,
      balanceApplied: row.balance_applied,
      ambiguous: row.ambiguous,
      simulated: row.simulated
    },
    { profileId: row.profile_id }
  );
}

function mapApprovalRow(row) {
  return normalizeApprovalExpiry(
    {
      requestId: row.request_id,
      teenProfileId: row.teen_profile_id,
      parentProfileId: row.parent_profile_id,
      paymentIntentId: row.payment_intent_id,
      merchant: row.merchant,
      amountPaise: Number(row.amount_paise),
      note: row.note,
      createdAt: new Date(row.created_at).toISOString(),
      expiresAt: new Date(row.expires_at).toISOString(),
      status: row.status,
      resolvedBy: row.resolved_by,
      resolvedAt: row.resolved_at ? new Date(row.resolved_at).toISOString() : null,
      resolutionNote: row.resolution_note,
      completedTxnId: row.completed_txn_id
    },
    Date.now()
  );
}

export class PostgresFinosRepository extends ProfileRepository {
  constructor(databaseUrl) {
    super();
    this.pool = new Pool({ connectionString: databaseUrl });
    this.storageType = 'postgresql';
  }

  resolveProfileId(profileId) {
    if (profileId === 'student') return 'student_hostel';
    if (profileId === 'teen') return 'teenager';
    if (profileId === 'pro') return 'professional';
    return profileId;
  }

  async initAndSeedIfEmpty() {
    const schemaSql = fs.readFileSync(SCHEMA_SQL_PATH, 'utf8');
    await this.pool.query(schemaSql);

    const countRes = await this.pool.query('SELECT COUNT(*)::int AS cnt FROM finos_profiles');
    if (countRes.rows[0].cnt === 0) {
      await this.seedFromDemo();
      return;
    }

    // Ensure newly added persona seeds (ramesh, ashok, vikram, velraj) exist without overwriting existing rows
    const seed = new InMemoryDemoRepository();
    for (const p of Object.values(seed.profiles)) {
      const exists = await this.pool.query(
        'SELECT 1 FROM finos_profiles WHERE profile_id = $1',
        [p.profileId]
      );
      if (exists.rowCount === 0) {
        await this.pool.query(
          `INSERT INTO finos_profiles
            (profile_id, display_name, subtitle, identity, permissions, intent, balance_paise, modules, family_members, last_ranked_order)
           VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10) ON CONFLICT (profile_id) DO NOTHING`,
          [
            p.profileId,
            p.displayName,
            p.subtitle,
            JSON.stringify(p.identity),
            JSON.stringify(p.permissions),
            JSON.stringify(p.intent),
            p.financialSnapshot.balancePaise,
            JSON.stringify(p.financialSnapshot.modules || {}),
            JSON.stringify(p.familyMembers || []),
            JSON.stringify([])
          ]
        );
        for (const t of p.financialSnapshot.transactions || []) {
          await this.pool.query(
            `INSERT INTO finos_transactions
              (txn_id, profile_id, entity_id, bank_account_id, bank_account_label, payment_source, type, amount_paise, currency, merchant, category, subcategory, note, timestamp, status, status_history, utr, payment_method, idempotency_key, original_txn_id, refunded_by_txn_id, ingestion_source, balance_applied, ambiguous, simulated)
             VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17,$18,$19,$20,$21,$22,$23,$24,$25)
             ON CONFLICT (txn_id) DO NOTHING`,
            [
              t.txnId, p.profileId, t.entityId || 'personal', t.bankAccountId,
              t.bankAccountLabel || '', t.paymentSource || 'finos', t.type, t.amountPaise,
              t.currency || 'INR', JSON.stringify(t.merchant || {}), t.category || 'General',
              t.subcategory || null, t.note || '', t.timestamp, t.status,
              JSON.stringify(t.statusHistory || []), t.utr, t.paymentMethod || 'UPI',
              t.idempotencyKey || null, t.originalTxnId || null, t.refundedByTxnId || null,
              t.ingestionSource || 'demo_seed', Boolean(t.balanceApplied), Boolean(t.ambiguous),
              Boolean(t.simulated !== false)
            ]
          );
        }
      }
    }
    await this.backfillAggregatesIfEmpty();
  }

  async backfillAggregatesIfEmpty() {
    const aggCheck = await this.pool.query('SELECT COUNT(*)::int AS cnt FROM finos_daily_aggregates');
    if (aggCheck.rows[0].cnt > 0) return;

    const txnsRes = await this.pool.query(
      'SELECT txn_id, profile_id, entity_id, payment_source, type, amount_paise, category, status, timestamp FROM finos_transactions ORDER BY timestamp ASC'
    );
    if (txnsRes.rowCount === 0) return;

    const client = await this.pool.connect();
    try {
      await client.query('BEGIN');
      for (const row of txnsRes.rows) {
        const txnObj = {
          txnId: row.txn_id,
          type: row.type,
          amountPaise: Number(row.amount_paise),
          category: row.category || 'General',
          status: row.status,
          timestamp: row.timestamp instanceof Date ? row.timestamp.toISOString() : String(row.timestamp)
        };
        await this.applyIncrementalAggregate(client, row.profile_id, txnObj);
        await client.query(
          `INSERT INTO finos_transactions_partitioned
            (txn_id, profile_id, entity_id, payment_source, type, amount_paise, category, status, timestamp)
           VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9)
           ON CONFLICT DO NOTHING`,
          [
            row.txn_id,
            row.profile_id,
            row.entity_id || 'personal',
            row.payment_source || 'finos',
            row.type,
            Number(row.amount_paise),
            row.category || 'General',
            row.status,
            txnObj.timestamp
          ]
        );
      }
      await client.query('COMMIT');
    } catch (err) {
      await client.query('ROLLBACK');
      throw err;
    } finally {
      client.release();
    }
  }

  async seedFromDemo() {
    const seed = new InMemoryDemoRepository();
    const client = await this.pool.connect();
    try {
      await client.query('BEGIN');
      await client.query(
        'TRUNCATE finos_learned_rules, finos_events, finos_transactions, finos_approvals, finos_profiles RESTART IDENTITY CASCADE'
      );

      for (const p of Object.values(seed.profiles)) {
        await client.query(
          `INSERT INTO finos_profiles
            (profile_id, display_name, subtitle, identity, permissions, intent, balance_paise, modules, family_members, last_ranked_order)
           VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10)`,
          [
            p.profileId,
            p.displayName,
            p.subtitle,
            JSON.stringify(p.identity),
            JSON.stringify(p.permissions),
            JSON.stringify(p.intent),
            p.financialSnapshot.balancePaise,
            JSON.stringify(p.financialSnapshot.modules || {}),
            JSON.stringify(p.familyMembers || []),
            JSON.stringify([])
          ]
        );

        for (const rawT of p.financialSnapshot.transactions || []) {
          const t = normalizeTransaction(rawT, { profileId: p.profileId });
          await client.query(
            `INSERT INTO finos_transactions
              (txn_id, profile_id, entity_id, bank_account_id, bank_account_label, payment_source, type, amount_paise, currency, merchant, category, subcategory, note, timestamp, status, status_history, utr, payment_method, idempotency_key, original_txn_id, refunded_by_txn_id, ingestion_source, balance_applied, ambiguous, simulated)
             VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17,$18,$19,$20,$21,$22,$23,$24,$25)
             ON CONFLICT (txn_id) DO NOTHING`,
            [
              t.txnId,
              p.profileId,
              t.entityId,
              t.bankAccountId,
              t.bankAccountLabel,
              t.paymentSource,
              t.type,
              t.amountPaise,
              t.currency,
              JSON.stringify(t.merchant),
              t.category,
              t.subcategory,
              t.note,
              t.timestamp,
              t.status,
              JSON.stringify(t.statusHistory),
              t.utr,
              t.paymentMethod,
              t.idempotencyKey,
              t.originalTxnId,
              t.refundedByTxnId,
              t.ingestionSource,
              t.balanceApplied,
              t.ambiguous,
              true
            ]
          );
        }
      }

      for (const [profId, evList] of Object.entries(seed.eventsByProfile)) {
        for (const ev of evList) {
          await client.query(
            `INSERT INTO finos_events (event_id, profile_id, event_type, feature_id, timestamp, metadata, ranking_weight_multiplier)
             VALUES ($1,$2,$3,$4,$5,$6,$7) ON CONFLICT (event_id) DO NOTHING`,
            [
              ev.eventId,
              profId,
              ev.eventType,
              ev.featureId,
              ev.timestamp,
              JSON.stringify(ev.metadata || {}),
              ev.rankingWeightMultiplier ?? 1.0
            ]
          );
        }
      }

      for (const apr of Object.values(seed.approvals)) {
        await client.query(
          `INSERT INTO finos_approvals
            (request_id, teen_profile_id, parent_profile_id, payment_intent_id, merchant, amount_paise, note, created_at, expires_at, status, resolved_by, resolved_at, resolution_note, completed_txn_id)
           VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14) ON CONFLICT (request_id) DO NOTHING`,
          [
            apr.requestId,
            apr.teenProfileId,
            apr.parentProfileId,
            apr.paymentIntentId,
            JSON.stringify(apr.merchant),
            apr.amountPaise,
            apr.note,
            apr.createdAt,
            apr.expiresAt,
            apr.status,
            apr.resolvedBy,
            apr.resolvedAt,
            apr.resolutionNote,
            apr.completedTxnId
          ]
        );
      }

      await client.query('COMMIT');
    } catch (err) {
      await client.query('ROLLBACK');
      throw err;
    } finally {
      client.release();
    }
  }

  async resetAll() {
    await this.seedFromDemo();
  }

  async checkHealth() {
    await this.pool.query('SELECT 1');
    return true;
  }

  async listProfiles() {
    const res = await this.pool.query(
      'SELECT profile_id, display_name, subtitle, identity, balance_paise FROM finos_profiles ORDER BY profile_id ASC'
    );
    return res.rows.map((r) => ({
      profileId: r.profile_id,
      displayName: r.display_name,
      subtitle: r.subtitle,
      persona: r.identity?.persona,
      roles: r.identity?.roles || [],
      controlMode: r.identity?.controlMode || 'own_controlled',
      balancePaise: Number(r.balance_paise)
    }));
  }

  async getProfileById(profileId) {
    const resolved = this.resolveProfileId(profileId);
    const profRes = await this.pool.query(
      'SELECT * FROM finos_profiles WHERE profile_id = $1',
      [resolved]
    );
    if (profRes.rowCount === 0) return null;
    const row = profRes.rows[0];
    const txns = await this.listTransactions(resolved);

    return {
      profileId: row.profile_id,
      displayName: row.display_name,
      subtitle: row.subtitle,
      identity: row.identity,
      permissions: row.permissions,
      intent: row.intent,
      familyMembers: row.family_members || [],
      financialSnapshot: {
        balancePaise: Number(row.balance_paise),
        updatedAt: new Date(row.updated_at).toISOString(),
        transactions: txns,
        modules: row.modules || {}
      }
    };
  }

  async updatePreferences(profileId, preferences) {
    const resolved = this.resolveProfileId(profileId);
    const current = await this.getProfileById(resolved);
    if (!current) return null;

    const nextIntent = { ...current.intent };
    if (Array.isArray(preferences.pinnedFeatures)) {
      nextIntent.pinnedFeatures = [...new Set(preferences.pinnedFeatures)];
    }
    if (Array.isArray(preferences.dismissedFeatures)) {
      nextIntent.dismissedFeatures = [...new Set(preferences.dismissedFeatures)];
    }
    if (Array.isArray(preferences.priorities)) {
      nextIntent.priorities = [...new Set(preferences.priorities)];
    }
    if (Array.isArray(preferences.goals)) {
      nextIntent.goals = preferences.goals;
    }

    await this.pool.query(
      'UPDATE finos_profiles SET intent = $1, updated_at = NOW() WHERE profile_id = $2',
      [JSON.stringify(nextIntent), resolved]
    );

    return this.getProfileById(resolved);
  }

  async updateProfileSettings(profileId, settings) {
    const resolved = this.resolveProfileId(profileId);
    const current = await this.getProfileById(resolved);
    if (!current) return null;

    const nextDisplayName = settings.displayName ?? current.displayName;
    const nextIdentity = { ...current.identity };
    const nextIntent = { ...current.intent };
    const nextModules = { ...(current.financialSnapshot.modules || {}) };
    let nextFamily = current.familyMembers || [];

    if (typeof settings.occupation === 'string') {
      nextIdentity.occupation = settings.occupation;
    }
    if (settings.enabledSpaces && typeof settings.enabledSpaces === 'object') {
      nextIdentity.enabledSpaces = {
        ...(nextIdentity.enabledSpaces || { personal: true, family: true, business: true, investments: true }),
        ...settings.enabledSpaces
      };
    }
    if (Array.isArray(settings.responsibilities)) {
      nextIdentity.responsibilities = settings.responsibilities;
    }
    if (Array.isArray(settings.familyMembers) && nextIdentity.controlMode === 'own_controlled') {
      nextFamily = settings.familyMembers;
    }
    if (Array.isArray(settings.goals)) {
      nextIntent.goals = settings.goals;
    }
    if (Array.isArray(settings.priorities)) {
      nextIntent.priorities = settings.priorities;
    }
    if (Array.isArray(settings.pinnedFeatures)) {
      nextIntent.pinnedFeatures = [...new Set(settings.pinnedFeatures)];
    }
    if (
      typeof settings.approvalThreshold === 'number' &&
      nextIdentity.controlMode === 'own_controlled'
    ) {
      nextModules.spendingLimit = {
        ...(nextModules.spendingLimit || { limit: 1000, spent: 0 }),
        approvalThreshold: settings.approvalThreshold
      };
    }

    await this.pool.query(
      `UPDATE finos_profiles
       SET display_name = $1, identity = $2, intent = $3, family_members = $4, modules = $5, updated_at = NOW()
       WHERE profile_id = $6`,
      [
        nextDisplayName,
        JSON.stringify(nextIdentity),
        JSON.stringify(nextIntent),
        JSON.stringify(nextFamily),
        JSON.stringify(nextModules),
        resolved
      ]
    );

    return this.getProfileById(resolved);
  }

  async getFinancialSnapshot(profileId) {
    const prof = await this.getProfileById(profileId);
    return prof ? prof.financialSnapshot : null;
  }

  async saveDemoSnapshot(profileId, snapshot) {
    const resolved = this.resolveProfileId(profileId);
    const current = await this.getFinancialSnapshot(resolved);
    if (!current) return null;

    const nextBalance =
      typeof snapshot.balancePaise === 'number' ? snapshot.balancePaise : current.balancePaise;
    const nextModules = snapshot.modules ? { ...current.modules, ...snapshot.modules } : current.modules;

    if (Array.isArray(snapshot.transactions)) {
      await this.saveTransactionsAndBalance(resolved, snapshot.transactions, nextBalance);
    }

    await this.pool.query(
      'UPDATE finos_profiles SET balance_paise = $1, modules = $2, updated_at = NOW() WHERE profile_id = $3',
      [nextBalance, JSON.stringify(nextModules), resolved]
    );

    return this.getFinancialSnapshot(resolved);
  }

  async getLastRankedOrder(profileId) {
    const resolved = this.resolveProfileId(profileId);
    const res = await this.pool.query(
      'SELECT last_ranked_order FROM finos_profiles WHERE profile_id = $1',
      [resolved]
    );
    return res.rowCount > 0 ? res.rows[0].last_ranked_order || [] : [];
  }

  async saveLastRankedOrder(profileId, order) {
    const resolved = this.resolveProfileId(profileId);
    await this.pool.query(
      'UPDATE finos_profiles SET last_ranked_order = $1 WHERE profile_id = $2',
      [JSON.stringify(order || []), resolved]
    );
  }

  async listTransactions(profileId) {
    const resolved = this.resolveProfileId(profileId);
    const res = await this.pool.query(
      'SELECT * FROM finos_transactions WHERE profile_id = $1 ORDER BY timestamp DESC',
      [resolved]
    );
    return res.rows.map(mapTxnRow);
  }

  async getTransactionById(profileId, txnId) {
    const resolved = this.resolveProfileId(profileId);
    const res = await this.pool.query(
      'SELECT * FROM finos_transactions WHERE profile_id = $1 AND txn_id = $2',
      [resolved, txnId]
    );
    return res.rowCount > 0 ? mapTxnRow(res.rows[0]) : null;
  }

  async updateTransactionFields(profileId, txnId, updates) {
    const resolved = this.resolveProfileId(profileId);
    const existing = await this.getTransactionById(resolved, txnId);
    if (!existing) return null;

    const note = typeof updates.note === 'string' ? updates.note : existing.note;
    const category = typeof updates.category === 'string' ? updates.category : existing.category;
    const subcategory =
      updates.subcategory !== undefined ? updates.subcategory : existing.subcategory;
    const entityId = updates.entityId || existing.entityId;

    await this.pool.query(
      `UPDATE finos_transactions
       SET note = $1, category = $2, subcategory = $3, entity_id = $4
       WHERE profile_id = $5 AND txn_id = $6`,
      [note, category, subcategory, entityId, resolved, txnId]
    );

    return this.getTransactionById(resolved, txnId);
  }

  async saveTransactionsAndBalance(profileId, nextTransactions, nextBalancePaise) {
    const resolved = this.resolveProfileId(profileId);
    const client = await this.pool.connect();
    try {
      await client.query('BEGIN');
      const existingRes = await client.query(
        'SELECT txn_id FROM finos_transactions WHERE profile_id = $1',
        [resolved]
      );
      const existingIds = new Set(existingRes.rows.map((r) => r.txn_id));

      for (const rawT of nextTransactions) {
        const t = normalizeTransaction(rawT, { profileId: resolved });
        const isNew = !existingIds.has(t.txnId);
        await client.query(
          `INSERT INTO finos_transactions
            (txn_id, profile_id, entity_id, bank_account_id, bank_account_label, payment_source, type, amount_paise, currency, merchant, category, subcategory, note, timestamp, status, status_history, utr, payment_method, idempotency_key, original_txn_id, refunded_by_txn_id, ingestion_source, balance_applied, ambiguous, simulated)
           VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17,$18,$19,$20,$21,$22,$23,$24,$25)
           ON CONFLICT (txn_id) DO UPDATE SET
             status = EXCLUDED.status,
             status_history = EXCLUDED.status_history,
             balance_applied = EXCLUDED.balance_applied,
             refunded_by_txn_id = EXCLUDED.refunded_by_txn_id,
             note = EXCLUDED.note,
             category = EXCLUDED.category,
             entity_id = EXCLUDED.entity_id`,
          [
            t.txnId,
            resolved,
            t.entityId,
            t.bankAccountId,
            t.bankAccountLabel,
            t.paymentSource,
            t.type,
            t.amountPaise,
            t.currency,
            JSON.stringify(t.merchant),
            t.category,
            t.subcategory,
            t.note,
            t.timestamp,
            t.status,
            JSON.stringify(t.statusHistory),
            t.utr,
            t.paymentMethod,
            t.idempotencyKey,
            t.originalTxnId,
            t.refundedByTxnId,
            t.ingestionSource,
            t.balanceApplied,
            t.ambiguous,
            true
          ]
        );
        if (isNew) {
          existingIds.add(t.txnId);
          await this.applyIncrementalAggregate(client, resolved, t);
          await this.enqueueOutbox(client, {
            aggregateType: 'transaction',
            aggregateId: t.txnId,
            eventType: 'snapshot_transaction_recorded',
            payload: { profileId: resolved, amountPaise: t.amountPaise, status: t.status, category: t.category }
          });
        }
      }

      if (typeof nextBalancePaise === 'number') {
        await client.query(
          'UPDATE finos_profiles SET balance_paise = $1, updated_at = NOW() WHERE profile_id = $2',
          [nextBalancePaise, resolved]
        );
      }
      await client.query('COMMIT');
    } catch (err) {
      await client.query('ROLLBACK');
      throw err;
    } finally {
      client.release();
    }

    return this.getFinancialSnapshot(resolved);
  }

  async listApprovals(profileId = null) {
    const res = profileId
      ? await this.pool.query(
          'SELECT * FROM finos_approvals WHERE teen_profile_id = $1 OR parent_profile_id = $1 ORDER BY created_at DESC',
          [this.resolveProfileId(profileId)]
        )
      : await this.pool.query('SELECT * FROM finos_approvals ORDER BY created_at DESC');
    return res.rows.map(mapApprovalRow);
  }

  async getApprovalById(requestId) {
    const res = await this.pool.query('SELECT * FROM finos_approvals WHERE request_id = $1', [
      requestId
    ]);
    return res.rowCount > 0 ? mapApprovalRow(res.rows[0]) : null;
  }

  async saveApproval(record) {
    await this.pool.query(
      `INSERT INTO finos_approvals
        (request_id, teen_profile_id, parent_profile_id, payment_intent_id, merchant, amount_paise, note, created_at, expires_at, status, resolved_by, resolved_at, resolution_note, completed_txn_id)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14)
       ON CONFLICT (request_id) DO UPDATE SET
         status = EXCLUDED.status,
         resolved_by = EXCLUDED.resolved_by,
         resolved_at = EXCLUDED.resolved_at,
         resolution_note = EXCLUDED.resolution_note,
         completed_txn_id = EXCLUDED.completed_txn_id`,
      [
        record.requestId,
        record.teenProfileId,
        record.parentProfileId,
        record.paymentIntentId,
        JSON.stringify(record.merchant),
        record.amountPaise,
        record.note,
        record.createdAt,
        record.expiresAt,
        record.status,
        record.resolvedBy,
        record.resolvedAt,
        record.resolutionNote,
        record.completedTxnId
      ]
    );
    return this.getApprovalById(record.requestId);
  }

  async getLearnedRules(profileId) {
    const resolved = this.resolveProfileId(profileId);
    const res = await this.pool.query(
      'SELECT merchant_key, category, entity_type FROM finos_learned_rules WHERE profile_id = $1',
      [resolved]
    );
    const out = {};
    for (const r of res.rows) {
      out[r.merchant_key] = { category: r.category, entityType: r.entity_type };
    }
    return out;
  }

  async saveLearnedRule(profileId, { merchantKey, category, entityType, txnId }) {
    const resolved = this.resolveProfileId(profileId);
    if (merchantKey) {
      await this.pool.query(
        `INSERT INTO finos_learned_rules (profile_id, merchant_key, category, entity_type)
         VALUES ($1,$2,$3,$4)
         ON CONFLICT (profile_id, merchant_key) DO UPDATE SET category = EXCLUDED.category, entity_type = EXCLUDED.entity_type`,
        [resolved, String(merchantKey).toLowerCase(), category, entityType]
      );
    }
    if (txnId) {
      await this.updateTransactionFields(resolved, txnId, { category, entityId: entityType });
    }
    return this.getLearnedRules(resolved);
  }

  // O(1) Profile header lookup without loading transaction history
  async getProfileHeader(profileId) {
    const resolved = this.resolveProfileId(profileId);
    const res = await this.pool.query('SELECT * FROM finos_profiles WHERE profile_id = $1', [resolved]);
    if (res.rowCount === 0) return null;
    const row = res.rows[0];
    return {
      profileId: row.profile_id,
      displayName: row.display_name,
      subtitle: row.subtitle,
      identity: row.identity,
      permissions: row.permissions,
      intent: row.intent,
      familyMembers: row.family_members || [],
      balancePaise: Number(row.balance_paise),
      modules: row.modules || {},
      updatedAt: new Date(row.updated_at).toISOString()
    };
  }

  // P0: Database-level pagination, filtering & sorting (never loads full history into Node memory)
  async queryTransactionsPaginated(profileId, query = {}) {
    const resolved = this.resolveProfileId(profileId);
    const page = Math.max(1, Number(query.page) || 1);
    const limit = Math.min(200, Math.max(1, Number(query.limit) || 25));
    const offset = (page - 1) * limit;

    const where = ['profile_id = $1'];
    const params = [resolved];
    let pIdx = 2;

    if (query.status) {
      where.push(`status = $${pIdx++}`);
      params.push(String(query.status));
    }
    if (query.type) {
      where.push(`type = $${pIdx++}`);
      params.push(String(query.type));
    }
    if (query.category) {
      where.push(`LOWER(category) = LOWER($${pIdx++})`);
      params.push(String(query.category));
    }
    if (query.bankAccountId) {
      where.push(`bank_account_id = $${pIdx++}`);
      params.push(String(query.bankAccountId));
    }
    if (query.paymentSource) {
      where.push(`payment_source = $${pIdx++}`);
      params.push(String(query.paymentSource));
    }
    if (query.dateFrom) {
      where.push(`timestamp >= $${pIdx++}::timestamptz`);
      params.push(String(query.dateFrom));
    }
    if (query.dateTo) {
      where.push(`timestamp <= $${pIdx++}::timestamptz`);
      params.push(`${String(query.dateTo)}T23:59:59.999Z`);
    }
    if (query.minAmount) {
      where.push(`amount_paise >= $${pIdx++}`);
      params.push(Math.round(Number(query.minAmount) * 100));
    }
    if (query.maxAmount) {
      where.push(`amount_paise <= $${pIdx++}`);
      params.push(Math.round(Number(query.maxAmount) * 100));
    }
    if (query.q) {
      const pattern = `%${String(query.q).trim()}%`;
      where.push(
        `(txn_id ILIKE $${pIdx} OR utr ILIKE $${pIdx} OR note ILIKE $${pIdx} OR category ILIKE $${pIdx} OR merchant->>'name' ILIKE $${pIdx})`
      );
      params.push(pattern);
      pIdx += 1;
    }

    const whereSql = where.join(' AND ');
    const sortMap = {
      newest: 'timestamp DESC',
      oldest: 'timestamp ASC',
      amount_desc: 'amount_paise DESC, timestamp DESC',
      amount_asc: 'amount_paise ASC, timestamp DESC'
    };
    const orderBy = sortMap[query.sortBy] || sortMap.newest;

    const rowsRes = await this.pool.query(
      `SELECT *, COUNT(*) OVER() AS full_count
       FROM finos_transactions
       WHERE ${whereSql}
       ORDER BY ${orderBy}
       LIMIT $${pIdx} OFFSET $${pIdx + 1}`,
      [...params, limit, offset]
    );

    const totalCount = rowsRes.rowCount > 0 ? Number(rowsRes.rows[0].full_count) : 0;
    const items = rowsRes.rows.map(mapTxnRow);

    // Summary from SQL aggregation (or monthly aggregate cache when unfiltered)
    const sumRes = await this.pool.query(
      `SELECT
         COUNT(*) FILTER (WHERE status = 'successful')::int AS successful_count,
         COUNT(*) FILTER (WHERE status = 'pending')::int AS pending_count,
         COUNT(*) FILTER (WHERE status = 'failed')::int AS failed_count,
         COALESCE(SUM(amount_paise) FILTER (WHERE status = 'successful' AND type = 'debit'), 0)::bigint AS total_expenses_paise,
         COALESCE(SUM(amount_paise) FILTER (WHERE status = 'successful' AND type = 'credit'), 0)::bigint AS total_income_paise
       FROM finos_transactions
       WHERE ${whereSql}`,
      params
    );

    const s = sumRes.rows[0] || {};
    const totalExpensesPaise = Number(s.total_expenses_paise || 0);
    const totalIncomePaise = Number(s.total_income_paise || 0);

    return {
      items,
      totalCount,
      page,
      limit,
      hasMore: offset + items.length < totalCount,
      summary: {
        successfulCount: Number(s.successful_count || 0),
        pendingCount: Number(s.pending_count || 0),
        failedCount: Number(s.failed_count || 0),
        totalExpensesPaise,
        totalIncomePaise,
        netFlowPaise: totalIncomePaise - totalExpensesPaise
      },
      facets: {
        categories: [...new Set(items.map((i) => i.category).filter(Boolean))],
        paymentSources: [...new Set(items.map((i) => i.paymentSource).filter(Boolean))]
      }
    };
  }

  // P0: Incremental Daily & Monthly Aggregate update + P1 Outbox insert
  async applyIncrementalAggregate(client, profileId, txn) {
    if (txn.status !== 'successful') return;
    const ts = new Date(txn.timestamp || Date.now());
    const dayDate = ts.toISOString().slice(0, 10);
    const monthKey = ts.toISOString().slice(0, 7);
    const debitAdd = txn.type === 'debit' ? Number(txn.amountPaise || 0) : 0;
    const creditAdd = txn.type === 'credit' ? Number(txn.amountPaise || 0) : 0;
    const cat = String(txn.category || 'General');

    await client.query(
      `INSERT INTO finos_daily_aggregates (profile_id, day_date, txn_count, total_debit_paise, total_credit_paise, categories, updated_at)
       VALUES ($1, $2::date, 1, $3, $4, jsonb_build_object($5::text, $3::bigint), NOW())
       ON CONFLICT (profile_id, day_date) DO UPDATE SET
         txn_count = finos_daily_aggregates.txn_count + 1,
         total_debit_paise = finos_daily_aggregates.total_debit_paise + $3,
         total_credit_paise = finos_daily_aggregates.total_credit_paise + $4,
         categories = jsonb_set(
           finos_daily_aggregates.categories,
           ARRAY[$5::text],
           to_jsonb(COALESCE((finos_daily_aggregates.categories->>$5::text)::bigint, 0) + $3),
           true
         ),
         updated_at = NOW()`,
      [profileId, dayDate, debitAdd, creditAdd, cat]
    );

    await client.query(
      `INSERT INTO finos_monthly_aggregates (profile_id, month_key, txn_count, total_debit_paise, total_credit_paise, categories, updated_at)
       VALUES ($1, $2, 1, $3, $4, jsonb_build_object($5::text, $3::bigint), NOW())
       ON CONFLICT (profile_id, month_key) DO UPDATE SET
         txn_count = finos_monthly_aggregates.txn_count + 1,
         total_debit_paise = finos_monthly_aggregates.total_debit_paise + $3,
         total_credit_paise = finos_monthly_aggregates.total_credit_paise + $4,
         categories = jsonb_set(
           finos_monthly_aggregates.categories,
           ARRAY[$5::text],
           to_jsonb(COALESCE((finos_monthly_aggregates.categories->>$5::text)::bigint, 0) + $3),
           true
         ),
         updated_at = NOW()`,
      [profileId, monthKey, debitAdd, creditAdd, cat]
    );
  }

  async enqueueOutbox(client, { aggregateType, aggregateId, eventType, payload }) {
    await client.query(
      `INSERT INTO finos_outbox (aggregate_type, aggregate_id, event_type, payload)
       VALUES ($1, $2, $3, $4)`,
      [aggregateType, aggregateId, eventType, JSON.stringify(payload || {})]
    );
  }

  // O(1) incremental transaction write: inserts single txn + partitioned copy + aggregates + outbox atomically
  async appendTransactionIncremental(profileId, t, nextBalancePaise) {
    const resolved = this.resolveProfileId(profileId);
    const client = await this.pool.connect();
    try {
      await client.query('BEGIN');
      await client.query(
        `INSERT INTO finos_transactions
          (txn_id, profile_id, entity_id, bank_account_id, bank_account_label, payment_source, type, amount_paise, currency, merchant, category, subcategory, note, timestamp, status, status_history, utr, payment_method, idempotency_key, original_txn_id, refunded_by_txn_id, ingestion_source, balance_applied, ambiguous, simulated)
         VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17,$18,$19,$20,$21,$22,$23,$24,$25)`,
        [
          t.txnId, resolved, t.entityId, t.bankAccountId, t.bankAccountLabel || '',
          t.paymentSource, t.type, t.amountPaise, t.currency || 'INR',
          JSON.stringify(t.merchant || {}), t.category, t.subcategory || null,
          t.note || '', t.timestamp, t.status, JSON.stringify(t.statusHistory || []),
          t.utr, t.paymentMethod || 'UPI', t.idempotencyKey || null,
          t.originalTxnId || null, t.refundedByTxnId || null,
          t.ingestionSource || 'finos_demo_checkout', Boolean(t.balanceApplied),
          Boolean(t.ambiguous), true
        ]
      );

      // P2: Mirror into time-partitioned table
      await client.query(
        `INSERT INTO finos_transactions_partitioned
          (txn_id, profile_id, entity_id, payment_source, type, amount_paise, category, status, timestamp)
         VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9)
         ON CONFLICT DO NOTHING`,
        [t.txnId, resolved, t.entityId || 'personal', t.paymentSource || 'finos', t.type, t.amountPaise, t.category || 'General', t.status, t.timestamp]
      );

      if (typeof nextBalancePaise === 'number') {
        await client.query(
          'UPDATE finos_profiles SET balance_paise = $1, updated_at = NOW() WHERE profile_id = $2',
          [nextBalancePaise, resolved]
        );
      }

      await this.applyIncrementalAggregate(client, resolved, t);
      await this.enqueueOutbox(client, {
        aggregateType: 'transaction',
        aggregateId: t.txnId,
        eventType: 'transaction_recorded',
        payload: { profileId: resolved, amountPaise: t.amountPaise, status: t.status, category: t.category }
      });

      await client.query('COMMIT');
      await this.invalidateContextCache(resolved);
    } catch (err) {
      await client.query('ROLLBACK');
      throw err;
    } finally {
      client.release();
    }
    return t;
  }

  async getAggregates(profileId) {
    const resolved = this.resolveProfileId(profileId);
    const [daily, monthly] = await Promise.all([
      this.pool.query(
        'SELECT day_date, txn_count, total_debit_paise, total_credit_paise, categories FROM finos_daily_aggregates WHERE profile_id = $1 ORDER BY day_date DESC LIMIT 31',
        [resolved]
      ),
      this.pool.query(
        'SELECT month_key, txn_count, total_debit_paise, total_credit_paise, categories FROM finos_monthly_aggregates WHERE profile_id = $1 ORDER BY month_key DESC LIMIT 12',
        [resolved]
      )
    ]);
    return {
      daily: daily.rows.map((r) => ({
        dayDate: r.day_date,
        txnCount: Number(r.txn_count),
        totalDebitPaise: Number(r.total_debit_paise),
        totalCreditPaise: Number(r.total_credit_paise),
        categories: r.categories || {}
      })),
      monthly: monthly.rows.map((r) => ({
        monthKey: r.month_key,
        txnCount: Number(r.txn_count),
        totalDebitPaise: Number(r.total_debit_paise),
        totalCreditPaise: Number(r.total_credit_paise),
        categories: r.categories || {}
      }))
    };
  }

  async getContextCache(profileId, configVersion) {
    const resolved = this.resolveProfileId(profileId);
    const res = await this.pool.query(
      `SELECT payload, computed_at FROM finos_context_cache
       WHERE profile_id = $1 AND config_version = $2 AND expires_at > NOW()`,
      [resolved, configVersion]
    );
    return res.rowCount > 0 ? res.rows[0].payload : null;
  }

  async setContextCache(profileId, configVersion, payload, ttlSeconds = 60) {
    const resolved = this.resolveProfileId(profileId);
    await this.pool.query(
      `INSERT INTO finos_context_cache (profile_id, config_version, payload, computed_at, expires_at)
       VALUES ($1, $2, $3, NOW(), NOW() + ($4 || ' seconds')::interval)
       ON CONFLICT (profile_id) DO UPDATE SET
         config_version = EXCLUDED.config_version,
         payload = EXCLUDED.payload,
         computed_at = NOW(),
         expires_at = EXCLUDED.expires_at`,
      [resolved, configVersion, JSON.stringify(payload), String(ttlSeconds)]
    );
  }

  async invalidateContextCache(profileId) {
    const resolved = this.resolveProfileId(profileId);
    await this.pool.query('DELETE FROM finos_context_cache WHERE profile_id = $1', [resolved]);
  }
}

export class PostgresEventRepository extends EventRepository {
  constructor(pgRepo) {
    super();
    this.pgRepo = pgRepo;
  }

  async listEventsByProfile(profileId) {
    const resolved = this.pgRepo.resolveProfileId(profileId);
    const res = await this.pgRepo.pool.query(
      'SELECT * FROM finos_events WHERE profile_id = $1 ORDER BY timestamp DESC LIMIT 250',
      [resolved]
    );
    return res.rows.map((r) => ({
      eventId: r.event_id,
      profileId: r.profile_id,
      eventType: r.event_type,
      featureId: r.feature_id,
      timestamp: new Date(r.timestamp).toISOString(),
      metadata: r.metadata || {},
      rankingWeightMultiplier: Number(r.ranking_weight_multiplier ?? 1.0)
    }));
  }

  async appendEvent(event) {
    const resolved = this.pgRepo.resolveProfileId(event.profileId);
    await this.pgRepo.pool.query(
      `INSERT INTO finos_events (event_id, profile_id, event_type, feature_id, timestamp, metadata, ranking_weight_multiplier)
       VALUES ($1,$2,$3,$4,$5,$6,$7)
       ON CONFLICT (event_id) DO NOTHING`,
      [
        event.eventId,
        resolved,
        event.eventType,
        event.featureId || null,
        event.timestamp,
        JSON.stringify(event.metadata || {}),
        event.rankingWeightMultiplier ?? 1.0
      ]
    );
    return { ...event, profileId: resolved };
  }
}
