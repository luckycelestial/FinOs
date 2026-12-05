/**
 * FinNest Security Phase 2: Centralized Data Classification Registry.
 * Levels:
 *   0 = PUBLIC
 *   1 = INTERNAL
 *   2 = CONFIDENTIAL
 *   3 = RESTRICTED (Requires AES-256-GCM application-level envelope encryption)
 */

export const DATA_LEVELS = {
  PUBLIC: 0,
  INTERNAL: 1,
  CONFIDENTIAL: 2,
  RESTRICTED: 3
};

export const DATA_CLASSIFICATION_REGISTRY = [
  {
    field: 'featureRegistry.features',
    level: DATA_LEVELS.PUBLIC,
    label: 'PUBLIC',
    encryptionRequired: false,
    retention: 'Indefinite (static catalog)',
    consumers: ['All UI clients', 'Context Engine']
  },
  {
    field: 'system.metrics.runtime',
    level: DATA_LEVELS.INTERNAL,
    label: 'INTERNAL',
    encryptionRequired: false,
    retention: 'In-memory rolling window',
    consumers: ['infra_admin']
  },
  {
    field: 'finos_transactions.txn_id',
    level: DATA_LEVELS.INTERNAL,
    label: 'INTERNAL',
    encryptionRequired: false,
    retention: '7 years (audit)',
    consumers: ['Authorized workspace members']
  },
  {
    field: 'finos_transactions.amount_paise',
    level: DATA_LEVELS.CONFIDENTIAL,
    label: 'CONFIDENTIAL',
    encryptionRequired: false, // Preserved for SQL aggregation & RLS-protected
    retention: '7 years',
    consumers: ['Authorized workspace members', 'Forecast/Insight/Aggregate Engines']
  },
  {
    field: 'finos_profiles.balance_paise',
    level: DATA_LEVELS.CONFIDENTIAL,
    label: 'CONFIDENTIAL',
    encryptionRequired: false,
    retention: 'Active account lifetime + 7 years',
    consumers: ['Authorized workspace members', 'Preflight/Forecast Engines']
  },
  {
    field: 'finos_daily_aggregates.totals',
    level: DATA_LEVELS.CONFIDENTIAL,
    label: 'CONFIDENTIAL',
    encryptionRequired: false,
    retention: '7 years',
    consumers: ['Authorized workspace members']
  },
  {
    field: 'finos_transactions.merchant.upiId',
    level: DATA_LEVELS.RESTRICTED,
    label: 'RESTRICTED',
    encryptionRequired: true,
    retention: '7 years (redacted on account deletion)',
    consumers: ['Authorized workspace members (transactions:read)']
  },
  {
    field: 'finos_transactions.note',
    level: DATA_LEVELS.RESTRICTED,
    label: 'RESTRICTED',
    encryptionRequired: true,
    retention: '7 years',
    consumers: ['Authorized workspace members (transactions:read)']
  },
  {
    field: 'finos_transactions.bank_account_label',
    level: DATA_LEVELS.RESTRICTED,
    label: 'RESTRICTED',
    encryptionRequired: true,
    retention: 'Active account lifetime',
    consumers: ['Authorized workspace members (transactions:read)']
  },
  {
    field: 'finos_profiles.family_members.upiId',
    level: DATA_LEVELS.RESTRICTED,
    label: 'RESTRICTED',
    encryptionRequired: true,
    retention: 'Active membership lifetime',
    consumers: ['family_admin', 'parent_guardian']
  },
  {
    field: 'finos_approvals.merchant_and_note',
    level: DATA_LEVELS.RESTRICTED,
    label: 'RESTRICTED',
    encryptionRequired: true,
    retention: '2 years',
    consumers: ['dependent', 'parent_guardian', 'family_admin']
  }
];

export function getClassificationForField(fieldName) {
  return DATA_CLASSIFICATION_REGISTRY.find((entry) => entry.field === fieldName) || null;
}
