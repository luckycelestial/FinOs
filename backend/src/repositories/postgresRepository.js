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
import {
  normalizeTransaction,
  buildWeeklyCategoryView
} from '../domain/transactionService.js';
import {
  buildCategoryDecisionRecord,
  resolveLatestDecisionsByTxn
} from '../domain/categorizationEngine.js';
import { withRlsTransaction } from '../security/rlsContext.js';
import {
  encryptTransactionRestrictedFields,
  decryptTransactionRestrictedFields
} from '../security/recordCrypto.js';
import {
  applyPaymentTransition,
  deriveBalanceAndViews
} from '../reliability/paymentStateMachine.js';

const { Pool } = pg;
const __dirname = path.dirname(fileURLToPath(import.meta.url));
const SCHEMA_SQL_PATH = path.resolve(__dirname, '../db/schema.sql');
const SECURITY_SCHEMA_SQL_PATH = path.resolve(__dirname, '../db/security_schema.sql');
const P2_ENCRYPTION_SCHEMA_SQL_PATH = path.resolve(__dirname, '../db/p2_encryption_schema.sql');
const INGESTION_SCHEMA_SQL_PATH = path.resolve(__dirname, '../db/ingestion_schema.sql');

function deriveAppPoolUrl(databaseUrl) {
  try {
    const parsed = new URL(databaseUrl);
    parsed.username = 'finos_app_user';
    parsed.password = 'finos_app_secret_pw';
    return parsed.toString();
  } catch (_err) {
    return databaseUrl;
  }
}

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
  constructor(databaseUrl, appDatabaseUrl = null) {
    super();
    this.pool = new Pool({ connectionString: databaseUrl });
    this.appPool = new Pool({ connectionString: appDatabaseUrl || deriveAppPoolUrl(databaseUrl) });
    this.storageType = 'postgresql';
    this.keyManager = null;
  }

  setKeyManager(keyManager) {
    this.keyManager = keyManager;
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
    if (fs.existsSync(SECURITY_SCHEMA_SQL_PATH)) {
      const secSql = fs.readFileSync(SECURITY_SCHEMA_SQL_PATH, 'utf8');
      await this.pool.query(secSql);
    }
    if (fs.existsSync(P2_ENCRYPTION_SCHEMA_SQL_PATH)) {
      const p2Sql = fs.readFileSync(P2_ENCRYPTION_SCHEMA_SQL_PATH, 'utf8');
      await this.pool.query(p2Sql);
    }
    if (process.env.ENABLE_INGESTION === 'true' && fs.existsSync(INGESTION_SCHEMA_SQL_PATH)) {
      const ingestionSql = fs.readFileSync(INGESTION_SCHEMA_SQL_PATH, 'utf8');
      await this.pool.query(ingestionSql);
    }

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
    return withRlsTransaction(this.appPool, async (client) => {
      const profRes = await client.query(
        'SELECT * FROM finos_profiles WHERE profile_id = $1',
        [resolved]
      );
      if (profRes.rowCount === 0) return null;
      const row = profRes.rows[0];
      const txnsRes = await client.query(
        'SELECT * FROM finos_transactions WHERE profile_id = $1 ORDER BY timestamp DESC LIMIT 250',
        [resolved]
      );
      const txns = await Promise.all(
        txnsRes.rows.map((r) =>
          decryptTransactionRestrictedFields(mapTxnRow(r), {
            workspaceId: resolved,
            keyManager: this.keyManager
          })
        )
      );

      return {
        profileId: row.profile_id,
        displayName: row.display_name,
        subtitle: row.subtitle,
        identity: row.identity,
        permissions: row.permissions,
        intent: row.intent,
        familyMembers: row.family_members,
        lastRankedOrder: row.last_ranked_order,
        isDemo: row.is_demo !== false,
        workspaceId: row.workspace_id || null,
        ownerUserId: row.owner_user_id || null,
        financialSnapshot: {
          balancePaise: Number(row.balance_paise),
          updatedAt: row.updated_at ? new Date(row.updated_at).toISOString() : new Date().toISOString(),
          transactions: txns,
          modules: row.modules || {}
        }
      };
    });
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
    const [res, decisionsByTxn] = await Promise.all([
      this.pool.query(
        'SELECT * FROM finos_transactions WHERE profile_id = $1 ORDER BY timestamp DESC',
        [resolved]
      ),
      this.getLatestDecisionsByTxn(resolved)
    ]);
    return res.rows.map((row) => {
      const txn = mapTxnRow(row);
      const dec = decisionsByTxn[txn.txnId];
      if (!dec) {
        return { ...txn, ledgerCategory: txn.category, categoryDecision: null };
      }
      return {
        ...txn,
        ledgerCategory: txn.category,
        category: dec.finalCategory,
        entityId: dec.entityType,
        entityType: dec.entityType,
        ambiguous: Boolean(dec.needsUserInput),
        categoryDecision: dec
      };
    });
  }

  async getTransactionById(profileId, txnId) {
    const resolved = this.resolveProfileId(profileId);
    const [res, decisionsByTxn] = await Promise.all([
      this.pool.query(
        'SELECT * FROM finos_transactions WHERE profile_id = $1 AND txn_id = $2',
        [resolved, txnId]
      ),
      this.getLatestDecisionsByTxn(resolved)
    ]);
    if (res.rowCount === 0) return null;
    const txn = mapTxnRow(res.rows[0]);
    const dec = decisionsByTxn[txn.txnId];
    if (!dec) {
      return { ...txn, ledgerCategory: txn.category, categoryDecision: null };
    }
    return {
      ...txn,
      ledgerCategory: txn.category,
      category: dec.finalCategory,
      entityId: dec.entityType,
      entityType: dec.entityType,
      ambiguous: Boolean(dec.needsUserInput),
      categoryDecision: dec
    };
  }

  async updateTransactionFields(profileId, txnId, updates) {
    const resolved = this.resolveProfileId(profileId);
    const existing = await this.getTransactionById(resolved, txnId);
    if (!existing) return null;

    const note = typeof updates.note === 'string' ? updates.note : existing.note;
    const subcategory =
      updates.subcategory !== undefined ? updates.subcategory : existing.subcategory;

    // Immutable ledger rule: do NOT mutate category or entity_id on finos_transactions.
    await this.pool.query(
      `UPDATE finos_transactions
       SET note = $1, subcategory = $2
       WHERE profile_id = $3 AND txn_id = $4`,
      [note, subcategory, resolved, txnId]
    );

    if (typeof updates.category === 'string' || updates.entityId) {
      const latestMap = await this.getLatestDecisionsByTxn(resolved);
      const prior = latestMap[txnId];
      const decision = buildCategoryDecisionRecord({
        profileId: resolved,
        txnId,
        supersedesDecisionId: prior?.decisionId || null,
        prediction: {
          category: typeof updates.category === 'string' ? updates.category : (prior?.finalCategory || existing.category),
          predictedCategory: prior?.predictedCategory || existing.ledgerCategory || existing.category,
          entityType: updates.entityId || prior?.entityType || existing.entityId || 'personal',
          confidence: 0.99,
          needsUserInput: false,
          stage: 'user_correction',
          reasonCode: 'learned_from_correction',
          reason: 'learned from your correction',
          topFeatures: []
        }
      });
      await this.saveCategoryDecision(resolved, decision);
    }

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

  async listCategoryDecisions(profileId) {
    const resolved = this.resolveProfileId(profileId);
    const res = await this.pool.query(
      'SELECT * FROM finos_category_decisions WHERE profile_id = $1 ORDER BY created_at ASC',
      [resolved]
    );
    return res.rows.map((r) => ({
      decisionId: r.decision_id,
      profileId: r.profile_id,
      txnId: r.txn_id,
      predictedCategory: r.predicted_category,
      finalCategory: r.final_category,
      entityType: r.entity_type,
      confidence: Number(r.confidence),
      stage: r.stage,
      reasonCode: r.reason_code,
      reasonDetail: r.reason_detail,
      topFeatures: r.top_features || [],
      needsUserInput: Boolean(r.needs_user_input),
      supersedesDecisionId: r.supersedes_decision_id || null,
      createdAt: new Date(r.created_at).toISOString()
    }));
  }

  async getLatestDecisionsByTxn(profileId) {
    const list = await this.listCategoryDecisions(profileId);
    return resolveLatestDecisionsByTxn(list);
  }

  async saveCategoryDecision(profileId, decision) {
    const resolved = this.resolveProfileId(profileId);
    await this.pool.query(
      `INSERT INTO finos_category_decisions
        (decision_id, profile_id, txn_id, predicted_category, final_category, entity_type, confidence, stage, reason_code, reason_detail, top_features, needs_user_input, supersedes_decision_id, created_at)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14)
       ON CONFLICT (decision_id) DO NOTHING`,
      [
        decision.decisionId,
        resolved,
        decision.txnId,
        decision.predictedCategory,
        decision.finalCategory,
        decision.entityType || 'personal',
        decision.confidence ?? 0,
        decision.stage || 'deterministic_rule',
        decision.reasonCode || 'unknown',
        decision.reasonDetail || '',
        JSON.stringify(decision.topFeatures || []),
        Boolean(decision.needsUserInput),
        decision.supersedesDecisionId || null,
        decision.createdAt || new Date().toISOString()
      ]
    );
    await this.rebuildWeeklyAggregates(resolved);
    await this.pool.query('DELETE FROM finos_forecasts WHERE profile_id = $1', [resolved]);
    await this.invalidateContextCache(resolved);
    return { ...decision, profileId: resolved };
  }

  async getFeedbackExamples(profileId) {
    const resolved = this.resolveProfileId(profileId);
    const res = await this.pool.query(
      `SELECT d.final_category, d.entity_type, t.merchant, t.note, t.amount_paise
       FROM finos_category_decisions d
       JOIN finos_transactions t ON d.txn_id = t.txn_id
       WHERE d.profile_id = $1 AND d.reason_code = 'learned_from_correction'`,
      [resolved]
    );
    return res.rows.map((r) => ({
      category: r.final_category,
      entityType: r.entity_type || 'personal',
      merchant: r.merchant || {},
      note: r.note || '',
      amountPaise: Number(r.amount_paise || 0)
    }));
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
      const existing = await this.getTransactionById(resolved, txnId);
      if (existing) {
        const latestMap = await this.getLatestDecisionsByTxn(resolved);
        const prior = latestMap[txnId];
        const decision = buildCategoryDecisionRecord({
          profileId: resolved,
          txnId,
          supersedesDecisionId: prior?.decisionId || null,
          prediction: {
            category,
            predictedCategory: prior?.predictedCategory || existing.ledgerCategory || existing.category,
            entityType: entityType || prior?.entityType || existing.entityId || 'personal',
            confidence: 0.99,
            needsUserInput: false,
            stage: 'user_correction',
            reasonCode: 'learned_from_correction',
            reason: 'learned from your correction',
            topFeatures: []
          }
        });
        await this.saveCategoryDecision(resolved, decision);
      }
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

    const { rowsRes, sumRes } = await withRlsTransaction(this.appPool, async (client) => {
      const rows = await client.query(
        `SELECT *, COUNT(*) OVER() AS full_count
         FROM finos_transactions
         WHERE ${whereSql}
         ORDER BY ${orderBy}
         LIMIT $${pIdx} OFFSET $${pIdx + 1}`,
        [...params, limit, offset]
      );
      const sum = await client.query(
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
      return { rowsRes: rows, sumRes: sum };
    });

    const totalCount = rowsRes.rowCount > 0 ? Number(rowsRes.rows[0].full_count) : 0;
    const items = await Promise.all(
      rowsRes.rows.map((r) =>
        decryptTransactionRestrictedFields(mapTxnRow(r), {
          workspaceId: resolved,
          keyManager: this.keyManager
        })
      )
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
  async appendTransactionIncremental(profileId, rawT, nextBalancePaise) {
    const resolved = this.resolveProfileId(profileId);
    const t = await encryptTransactionRestrictedFields(rawT, {
      workspaceId: resolved,
      keyManager: this.keyManager
    });
    await withRlsTransaction(this.appPool, async (client) => {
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
    });
    await this.invalidateContextCache(resolved);
    return t;
  }

  async rebuildWeeklyAggregates(profileId) {
    const resolved = this.resolveProfileId(profileId);
    const [txnRes, decisionsByTxn] = await Promise.all([
      this.pool.query('SELECT * FROM finos_transactions WHERE profile_id = $1 ORDER BY timestamp ASC', [resolved]),
      this.getLatestDecisionsByTxn(resolved)
    ]);
    const txns = txnRes.rows.map(mapTxnRow);
    const view = buildWeeklyCategoryView(txns, decisionsByTxn);

    const client = await this.pool.connect();
    try {
      await client.query('BEGIN');
      await client.query('DELETE FROM finos_weekly_aggregates WHERE profile_id = $1', [resolved]);
      for (const r of view.rows) {
        await client.query(
          `INSERT INTO finos_weekly_aggregates
            (profile_id, week_start, category, entity_type, txn_count, total_debit_paise, total_credit_paise, net_cash_paise, updated_at)
           VALUES ($1,$2::date,$3,$4,$5,$6,$7,$8,NOW())`,
          [resolved, r.weekStart, r.category, r.entityType, r.txnCount, r.totalDebitPaise, r.totalCreditPaise, r.netCashPaise]
        );
      }
      await client.query('COMMIT');
    } catch (err) {
      await client.query('ROLLBACK');
      throw err;
    } finally {
      client.release();
    }
    return view;
  }

  async getAggregates(profileId) {
    const resolved = this.resolveProfileId(profileId);
    return withRlsTransaction(this.appPool, async (client) => {
      const [daily, monthly, weeklyView] = await Promise.all([
        client.query(
          'SELECT day_date, txn_count, total_debit_paise, total_credit_paise, categories FROM finos_daily_aggregates WHERE profile_id = $1 ORDER BY day_date DESC LIMIT 31',
          [resolved]
        ),
        client.query(
          'SELECT month_key, txn_count, total_debit_paise, total_credit_paise, categories FROM finos_monthly_aggregates WHERE profile_id = $1 ORDER BY month_key DESC LIMIT 12',
          [resolved]
        ),
        this.rebuildWeeklyAggregates(resolved)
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
        })),
        weekly: weeklyView
      };
    });
  }

  async getSavedForecast(profileId) {
    const resolved = this.resolveProfileId(profileId);
    const res = await this.pool.query(
      'SELECT forecast_payload FROM finos_forecasts WHERE profile_id = $1',
      [resolved]
    );
    return res.rowCount > 0 ? res.rows[0].forecast_payload : null;
  }

  async saveForecast(profileId, forecast) {
    const resolved = this.resolveProfileId(profileId);
    await this.pool.query(
      `INSERT INTO finos_forecasts (profile_id, forecast_payload, computed_at)
       VALUES ($1, $2, NOW())
       ON CONFLICT (profile_id) DO UPDATE SET
         forecast_payload = EXCLUDED.forecast_payload,
         computed_at = NOW()`,
      [resolved, JSON.stringify(forecast)]
    );
    return forecast;
  }

  async getContextCache(profileId, configVersion) {
    const resolved = this.resolveProfileId(profileId);
    return withRlsTransaction(this.appPool, async (client) => {
      const res = await client.query(
        `SELECT payload, computed_at FROM finos_context_cache
         WHERE profile_id = $1 AND config_version = $2 AND expires_at > NOW()`,
        [resolved, configVersion]
      );
      return res.rowCount > 0 ? res.rows[0].payload : null;
    });
  }

  async setContextCache(profileId, configVersion, payload, ttlSeconds = 60) {
    const resolved = this.resolveProfileId(profileId);
    await withRlsTransaction(this.appPool, async (client) => {
      await client.query(
        `INSERT INTO finos_context_cache (profile_id, config_version, payload, computed_at, expires_at)
         VALUES ($1, $2, $3, NOW(), NOW() + ($4 || ' seconds')::interval)
         ON CONFLICT (profile_id) DO UPDATE SET
           config_version = EXCLUDED.config_version,
           payload = EXCLUDED.payload,
           computed_at = NOW(),
           expires_at = EXCLUDED.expires_at`,
        [resolved, configVersion, JSON.stringify(payload), String(ttlSeconds)]
      );
    });
  }

  async invalidateContextCache(profileId) {
    const resolved = this.resolveProfileId(profileId);
    await withRlsTransaction(this.appPool, async (client) => {
      await client.query('DELETE FROM finos_context_cache WHERE profile_id = $1', [resolved]);
    });
  }

  /**
   * Guarantees idempotent ingestion via (source, event_id) webhook_inbox deduplication,
   * atomic payment_states transition checks, and finos_events ledger recording inside
   * a single PostgreSQL transaction.
   */
  async ingestEvent(event = {}) {
    if (process.env.ENABLE_INGESTION !== 'true') {
      throw new Error('Ingestion layer is disabled (set ENABLE_INGESTION=true)');
    }
    const source = String(event.source || 'webhook').trim();
    const eventId = String(event.eventId || '').trim();
    if (!source || !eventId) {
      throw new Error('ingestEvent requires non-empty source and eventId');
    }
    const txnRef = String(event.txnRef || event.txId || eventId).trim();
    const targetState = String(event.targetState || event.state || '').trim().toUpperCase();
    const resolvedProfileId = event.profileId ? this.resolveProfileId(event.profileId) : null;
    const receivedAt = event.receivedAt || new Date().toISOString();
    const payload = event.payload !== undefined ? event.payload : event;

    return withRlsTransaction(this.appPool, async (client) => {
      const inboxRes = await client.query(
        `INSERT INTO webhook_inbox (source, event_id, profile_id, payload, received_at)
         VALUES ($1, $2, $3, $4::jsonb, $5)
         ON CONFLICT (source, event_id) DO NOTHING
         RETURNING event_id`,
        [source, eventId, resolvedProfileId, JSON.stringify(payload), receivedAt]
      );

      const stateRes = await client.query(
        `SELECT state, profile_id FROM payment_states WHERE txn_ref = $1 FOR UPDATE`,
        [txnRef]
      );
      const previousState = stateRes.rows[0]?.state || null;

      if (inboxRes.rowCount === 0) {
        return {
          status: 'duplicate',
          source,
          eventId,
          txnRef,
          state: previousState,
          previousState
        };
      }

      const transition = applyPaymentTransition(previousState, targetState);

      if (!transition.allowed) {
        return {
          status: 'ignored_stale',
          source,
          eventId,
          txnRef,
          state: transition.nextState,
          previousState: transition.previousState
        };
      }

      await client.query(
        `INSERT INTO payment_states (txn_ref, profile_id, state, updated_at)
         VALUES ($1, $2, $3, $4)
         ON CONFLICT (txn_ref) DO UPDATE
         SET state = EXCLUDED.state,
             profile_id = COALESCE(EXCLUDED.profile_id, payment_states.profile_id),
             updated_at = EXCLUDED.updated_at`,
        [txnRef, resolvedProfileId, transition.nextState, receivedAt]
      );

      if (resolvedProfileId) {
        await client.query(
          `INSERT INTO finos_events (event_id, profile_id, event_type, feature_id, timestamp, metadata, ranking_weight_multiplier)
           VALUES ($1, $2, $3, $4, $5, $6::jsonb, $7)
           ON CONFLICT (event_id) DO NOTHING`,
          [
            event.ledgerEventId || `ingest_${source}_${eventId}`,
            resolvedProfileId,
            event.eventType || `payment_${transition.nextState.toLowerCase()}`,
            event.featureId || 'payments',
            receivedAt,
            JSON.stringify({
              ...(event.metadata || {}),
              source,
              eventId,
              txnRef,
              previousState: transition.previousState,
              state: transition.nextState
            }),
            event.rankingWeightMultiplier ?? 1.0
          ]
        );
      }

      return {
        status: 'applied',
        source,
        eventId,
        txnRef,
        state: transition.nextState,
        previousState: transition.previousState
      };
    });
  }

  /**
   * Derives balance and status views from payment_states where ONLY 'SUCCESS' counts.
   */
  async getPaymentStateDerivedView(profileId, baseBalancePaise = null) {
    if (process.env.ENABLE_INGESTION !== 'true') {
      throw new Error('Ingestion layer is disabled (set ENABLE_INGESTION=true)');
    }
    const resolved = this.resolveProfileId(profileId);

    const { rows, effectiveBase } = await withRlsTransaction(this.appPool, async (client) => {
      let base = baseBalancePaise !== null && baseBalancePaise !== undefined ? Number(baseBalancePaise) : null;
      if (base === null) {
        const profRes = await client.query('SELECT balance_paise FROM finos_profiles WHERE profile_id = $1', [resolved]);
        base = Number(profRes.rows[0]?.balance_paise ?? 0);
      }

      const res = await client.query(
        `SELECT DISTINCT ON (ps.txn_ref)
           ps.txn_ref,
           ps.profile_id,
           ps.state,
           ps.updated_at,
           wi.payload
         FROM payment_states ps
         LEFT JOIN webhook_inbox wi
           ON COALESCE(wi.payload->>'txnRef', wi.payload->>'txId', wi.event_id) = ps.txn_ref
         WHERE ps.profile_id = $1
         ORDER BY ps.txn_ref,
           (CASE WHEN wi.payload ? 'amountPaise' OR wi.payload ? 'amount_paise' THEN 0 ELSE 1 END),
           wi.received_at DESC`,
        [resolved]
      );
      return { rows: res.rows, effectiveBase: base };
    });

    const states = rows.map((r) => {
      const meta = r.payload || {};
      return {
        txnRef: r.txn_ref,
        profileId: r.profile_id,
        state: r.state,
        type: String(meta.type || 'debit').toLowerCase(),
        amountPaise: Number(meta.amountPaise ?? meta.amount_paise ?? 0),
        updatedAt: new Date(r.updated_at).toISOString()
      };
    });

    return {
      profileId: resolved,
      ...deriveBalanceAndViews(states, effectiveBase),
      states
    };
  }

  /**
   * Returns terminal SUCCESS items from payment_states + webhook_inbox (never edits ledger).
   */
  async getLedgerSuccessItems(profileId = null) {
    if (process.env.ENABLE_INGESTION !== 'true') {
      throw new Error('Ingestion layer is disabled (set ENABLE_INGESTION=true)');
    }
    const resolvedFilter = profileId ? this.resolveProfileId(profileId) : null;

    const rows = await withRlsTransaction(this.appPool, async (client) => {
      const res = await client.query(
        `SELECT DISTINCT ON (ps.txn_ref)
           ps.txn_ref,
           ps.profile_id,
           ps.state,
           ps.updated_at,
           wi.payload
         FROM payment_states ps
         LEFT JOIN webhook_inbox wi
           ON COALESCE(wi.payload->>'txnRef', wi.payload->>'txId', wi.event_id) = ps.txn_ref
         WHERE ps.state = 'SUCCESS'
           AND ($1::text IS NULL OR ps.profile_id = $1)
         ORDER BY ps.txn_ref,
           (CASE WHEN wi.payload ? 'amountPaise' OR wi.payload ? 'amount_paise' THEN 0 ELSE 1 END),
           wi.received_at DESC`,
        [resolvedFilter]
      );
      return res.rows;
    });

    return rows.map((r) => {
      const meta = r.payload || {};
      return {
        txnRef: r.txn_ref,
        profileId: r.profile_id,
        state: r.state,
        type: String(meta.type || 'debit').toLowerCase(),
        amountPaise: Math.round(Number(meta.amountPaise ?? meta.amount_paise ?? 0)),
        updatedAt: new Date(r.updated_at).toISOString()
      };
    });
  }

  /**
   * Persists reconciliation tasks idempotently without modifying any ledger table.
   */
  async upsertReconciliationTasks(tasks = []) {
    if (process.env.ENABLE_INGESTION !== 'true') {
      throw new Error('Ingestion layer is disabled (set ENABLE_INGESTION=true)');
    }
    if (!tasks.length) return [];

    return withRlsTransaction(this.appPool, async (client) => {
      const saved = [];
      for (const task of tasks) {
        const resolvedPid = task.profileId ? this.resolveProfileId(task.profileId) : null;
        const taskId = task.taskId || `recon_${task.txnRef}_${task.mismatchType}`;
        const res = await client.query(
          `INSERT INTO reconciliation_tasks
             (task_id, txn_ref, profile_id, mismatch_type, expected_amount_paise, actual_amount_paise, expected_state, actual_state, status, details)
           VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10::jsonb)
           ON CONFLICT (txn_ref, mismatch_type) DO UPDATE
           SET profile_id = COALESCE(EXCLUDED.profile_id, reconciliation_tasks.profile_id),
               expected_amount_paise = EXCLUDED.expected_amount_paise,
               actual_amount_paise = EXCLUDED.actual_amount_paise,
               expected_state = EXCLUDED.expected_state,
               actual_state = EXCLUDED.actual_state,
               details = EXCLUDED.details,
               updated_at = NOW()
           RETURNING *`,
          [
            taskId,
            task.txnRef,
            resolvedPid,
            task.mismatchType,
            task.expectedAmountPaise ?? null,
            task.actualAmountPaise ?? null,
            task.expectedState ?? null,
            task.actualState ?? null,
            task.status || 'open',
            JSON.stringify(task.details || {})
          ]
        );
        const r = res.rows[0];
        saved.push({
          taskId: r.task_id,
          txnRef: r.txn_ref,
          profileId: r.profile_id,
          mismatchType: r.mismatch_type,
          expectedAmountPaise: r.expected_amount_paise !== null ? Number(r.expected_amount_paise) : null,
          actualAmountPaise: r.actual_amount_paise !== null ? Number(r.actual_amount_paise) : null,
          expectedState: r.expected_state,
          actualState: r.actual_state,
          status: r.status,
          details: r.details || {},
          createdAt: new Date(r.created_at).toISOString(),
          updatedAt: new Date(r.updated_at).toISOString()
        });
      }
      return saved;
    });
  }

  async listReconciliationTasks(profileId = null) {
    if (process.env.ENABLE_INGESTION !== 'true') {
      throw new Error('Ingestion layer is disabled (set ENABLE_INGESTION=true)');
    }
    const resolvedFilter = profileId ? this.resolveProfileId(profileId) : null;
    const rows = await withRlsTransaction(this.appPool, async (client) => {
      const res = await client.query(
        `SELECT * FROM reconciliation_tasks
         WHERE ($1::text IS NULL OR profile_id = $1)
         ORDER BY created_at DESC`,
        [resolvedFilter]
      );
      return res.rows;
    });
    return rows.map((r) => ({
      taskId: r.task_id,
      txnRef: r.txn_ref,
      profileId: r.profile_id,
      mismatchType: r.mismatch_type,
      expectedAmountPaise: r.expected_amount_paise !== null ? Number(r.expected_amount_paise) : null,
      actualAmountPaise: r.actual_amount_paise !== null ? Number(r.actual_amount_paise) : null,
      expectedState: r.expected_state,
      actualState: r.actual_state,
      status: r.status,
      details: r.details || {},
      createdAt: new Date(r.created_at).toISOString(),
      updatedAt: new Date(r.updated_at).toISOString()
    }));
  }
}

export class PostgresEventRepository extends EventRepository {
  constructor(pgRepo) {
    super();
    this.pgRepo = pgRepo;
  }

  async listEventsByProfile(profileId) {
    const resolved = this.pgRepo.resolveProfileId(profileId);
    return withRlsTransaction(this.pgRepo.appPool, async (client) => {
      const res = await client.query(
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
    });
  }

  async appendEvent(event) {
    const resolved = this.pgRepo.resolveProfileId(event.profileId);
    await withRlsTransaction(this.pgRepo.appPool, async (client) => {
      await client.query(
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
    });
    return { ...event, profileId: resolved };
  }
}
