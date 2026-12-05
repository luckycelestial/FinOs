import crypto from 'node:crypto';
import { withRlsTransaction } from './rlsContext.js';
import {
  encryptTransactionRestrictedFields,
  decryptTransactionRestrictedFields
} from './recordCrypto.js';

export async function rotateAndReencryptWorkspace({
  pool = null,
  keyManager,
  workspaceId,
  profileId,
  batchSize = 50
}) {
  const newKey = await keyManager.rotateWorkspaceDek(workspaceId);
  const jobId = `rot_${crypto.randomBytes(6).toString('hex')}`;

  if (!pool) {
    return {
      jobId,
      workspaceId,
      targetKeyId: newKey.keyId,
      targetKeyVersion: newKey.version,
      processedCount: 0,
      batches: 0,
      status: 'completed'
    };
  }

  let lastTxnId = '';
  let processedCount = 0;
  let batches = 0;

  await withRlsTransaction(
    pool,
    async (client) => {
      await client.query(
        `INSERT INTO finos_key_rotation_jobs
           (job_id, workspace_id, target_key_id, target_key_version, last_processed_txn_id, processed_count, status)
         VALUES ($1, $2, $3, $4, '', 0, 'running')`,
        [jobId, workspaceId, newKey.keyId, newKey.version]
      );
    },
    { userId: 'system', authorizedProfileIds: [], rlsMode: 'system_admin' }
  );

  try {
    while (true) {
      const batchRows = await withRlsTransaction(
        pool,
        async (client) => {
          const res = await client.query(
            `SELECT txn_id, note, bank_account_label, merchant
             FROM finos_transactions
             WHERE profile_id = $1 AND txn_id > $2
             ORDER BY txn_id ASC
             LIMIT $3`,
            [profileId, lastTxnId, batchSize]
          );
          return res.rows;
        },
        { userId: 'system', authorizedProfileIds: [profileId], rlsMode: 'system_admin' }
      );

      if (batchRows.length === 0) break;
      batches += 1;

      await withRlsTransaction(
        pool,
        async (client) => {
          for (const row of batchRows) {
            const plain = await decryptTransactionRestrictedFields(
              {
                txnId: row.txn_id,
                note: row.note,
                bankAccountLabel: row.bank_account_label,
                merchant: row.merchant || {}
              },
              { workspaceId, keyManager }
            );
            const reEncrypted = await encryptTransactionRestrictedFields(plain, {
              workspaceId,
              keyManager
            });
            await client.query(
              `UPDATE finos_transactions
               SET note = $1, bank_account_label = $2, merchant = $3
               WHERE txn_id = $4`,
              [
                reEncrypted.note || '',
                reEncrypted.bankAccountLabel || '',
                JSON.stringify(reEncrypted.merchant || {}),
                row.txn_id
              ]
            );
            lastTxnId = row.txn_id;
            processedCount += 1;
          }
          await client.query(
            `UPDATE finos_key_rotation_jobs
             SET last_processed_txn_id = $1, processed_count = $2, updated_at = NOW()
             WHERE job_id = $3`,
            [lastTxnId, processedCount, jobId]
          );
        },
        { userId: 'system', authorizedProfileIds: [profileId], rlsMode: 'system_admin' }
      );
    }

    await withRlsTransaction(
      pool,
      async (client) => {
        await client.query(
          `UPDATE finos_key_rotation_jobs SET status = 'completed', updated_at = NOW() WHERE job_id = $1`,
          [jobId]
        );
      },
      { userId: 'system', authorizedProfileIds: [], rlsMode: 'system_admin' }
    );

    return {
      jobId,
      workspaceId,
      targetKeyId: newKey.keyId,
      targetKeyVersion: newKey.version,
      processedCount,
      batches,
      status: 'completed'
    };
  } catch (err) {
    await withRlsTransaction(
      pool,
      async (client) => {
        await client.query(
          `UPDATE finos_key_rotation_jobs SET status = 'failed', error_message = $1, updated_at = NOW() WHERE job_id = $2`,
          [err.message, jobId]
        );
      },
      { userId: 'system', authorizedProfileIds: [], rlsMode: 'system_admin' }
    );
    throw err;
  }
}
