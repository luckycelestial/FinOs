/**
 * Settlement Reconciler (backend/src/reliability/reconciler.js)
 *
 * Guarantees:
 * 1. Compares authoritative ledger SUCCESS payments against scenarios/settlement.json (or provided items).
 * 2. Emits idempotent reconciliation_tasks rows for missing_in_ledger, missing_in_settlement,
 *    amount_mismatch, type_mismatch, and profile_mismatch discrepancies.
 * 3. Strictly read-only on the ledger: NEVER edits finos_transactions, finos_events, payment_states, or webhook_inbox.
 */

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const DEFAULT_SETTLEMENT_PATH = path.resolve(__dirname, '../../../scenarios/settlement.json');

export function diffLedgerAgainstSettlement(ledgerSuccessItems = [], settlementItems = []) {
  const ledgerByTxn = new Map();
  for (const item of ledgerSuccessItems) {
    if (String(item.state || '').toUpperCase() !== 'SUCCESS') continue;
    ledgerByTxn.set(String(item.txnRef), item);
  }

  const settlementByTxn = new Map();
  for (const item of settlementItems) {
    settlementByTxn.set(String(item.txnRef), item);
  }

  const tasks = [];
  let matchedCount = 0;

  for (const [txnRef, sItem] of settlementByTxn.entries()) {
    const lItem = ledgerByTxn.get(txnRef);
    const expectedAmountPaise = Math.round(Number(sItem.amountPaise ?? 0));
    const expectedState = String(sItem.state || 'SUCCESS').toUpperCase();

    if (!lItem) {
      tasks.push({
        txnRef,
        profileId: sItem.profileId || null,
        mismatchType: 'missing_in_ledger',
        expectedAmountPaise,
        actualAmountPaise: null,
        expectedState,
        actualState: null,
        status: 'open',
        details: { settlementItem: sItem }
      });
      continue;
    }

    const actualAmountPaise = Math.round(Number(lItem.amountPaise ?? 0));
    let hadMismatch = false;

    if (actualAmountPaise !== expectedAmountPaise) {
      hadMismatch = true;
      tasks.push({
        txnRef,
        profileId: lItem.profileId || sItem.profileId || null,
        mismatchType: 'amount_mismatch',
        expectedAmountPaise,
        actualAmountPaise,
        expectedState,
        actualState: lItem.state,
        status: 'open',
        details: { ledgerItem: lItem, settlementItem: sItem }
      });
    }

    const expectedType = String(sItem.type || 'debit').toLowerCase();
    const actualType = String(lItem.type || 'debit').toLowerCase();
    if (expectedType !== actualType) {
      hadMismatch = true;
      tasks.push({
        txnRef,
        profileId: lItem.profileId || sItem.profileId || null,
        mismatchType: 'type_mismatch',
        expectedAmountPaise,
        actualAmountPaise,
        expectedState,
        actualState: lItem.state,
        status: 'open',
        details: { expectedType, actualType }
      });
    }

    if (sItem.profileId && lItem.profileId && sItem.profileId !== lItem.profileId) {
      hadMismatch = true;
      tasks.push({
        txnRef,
        profileId: lItem.profileId,
        mismatchType: 'profile_mismatch',
        expectedAmountPaise,
        actualAmountPaise,
        expectedState,
        actualState: lItem.state,
        status: 'open',
        details: { expectedProfileId: sItem.profileId, actualProfileId: lItem.profileId }
      });
    }

    if (!hadMismatch) {
      matchedCount += 1;
    }
  }

  for (const [txnRef, lItem] of ledgerByTxn.entries()) {
    if (!settlementByTxn.has(txnRef)) {
      tasks.push({
        txnRef,
        profileId: lItem.profileId || null,
        mismatchType: 'missing_in_settlement',
        expectedAmountPaise: null,
        actualAmountPaise: Math.round(Number(lItem.amountPaise ?? 0)),
        expectedState: null,
        actualState: lItem.state,
        status: 'open',
        details: { ledgerItem: lItem }
      });
    }
  }

  return { matchedCount, tasks };
}

export async function reconcileSettlement({
  profileRepo,
  authService = null,
  settlementPath = DEFAULT_SETTLEMENT_PATH,
  settlementItems = null,
  profileId = null
}) {
  if (process.env.ENABLE_INGESTION !== 'true') {
    throw new Error('Ingestion layer is disabled (set ENABLE_INGESTION=true)');
  }

  const items = Array.isArray(settlementItems)
    ? settlementItems
    : JSON.parse(fs.readFileSync(settlementPath, 'utf8')).items || [];

  const ledgerSuccessItems = await profileRepo.getLedgerSuccessItems(profileId);
  const { matchedCount, tasks } = diffLedgerAgainstSettlement(ledgerSuccessItems, items);
  const savedTasks = await profileRepo.upsertReconciliationTasks(tasks);

  if (authService && typeof authService.logSecurityEvent === 'function') {
    await authService.logSecurityEvent({
      userId: 'system:reconciler',
      eventType: 'reconciliation_completed',
      resourceType: 'reconciliation_tasks',
      workspaceId: profileId,
      outcome: 'allowed',
      detail: {
        ledgerCount: ledgerSuccessItems.length,
        settlementCount: items.length,
        matchedCount,
        taskCount: savedTasks.length
      }
    });
  }

  return {
    ledgerCount: ledgerSuccessItems.length,
    settlementCount: items.length,
    matchedCount,
    tasksCreatedOrUpdated: savedTasks.length,
    tasks: savedTasks
  };
}
