import {
  encryptField,
  decryptField,
  parseCiphertext,
  isEncryptedPayload
} from './encryptionService.js';

export async function encryptTransactionRestrictedFields(txn, { workspaceId, keyManager }) {
  if (!keyManager || !workspaceId || !txn?.txnId) return txn;
  const { keyId, version, dekBuffer } = await keyManager.getOrCreateActiveDek(workspaceId);

  const next = {
    ...txn,
    merchant: { ...(txn.merchant || {}) }
  };

  if (next.note && !isEncryptedPayload(next.note)) {
    next.note = encryptField({
      plaintext: next.note,
      dekBuffer,
      keyId,
      keyVersion: version,
      aadContext: { workspaceId, recordId: txn.txnId, fieldName: 'note' }
    });
  }

  if (next.bankAccountLabel && !isEncryptedPayload(next.bankAccountLabel)) {
    next.bankAccountLabel = encryptField({
      plaintext: next.bankAccountLabel,
      dekBuffer,
      keyId,
      keyVersion: version,
      aadContext: { workspaceId, recordId: txn.txnId, fieldName: 'bank_account_label' }
    });
  }

  if (next.merchant?.upiId && !isEncryptedPayload(next.merchant.upiId)) {
    next.merchant.upiId = encryptField({
      plaintext: next.merchant.upiId,
      dekBuffer,
      keyId,
      keyVersion: version,
      aadContext: { workspaceId, recordId: txn.txnId, fieldName: 'merchant.upiId' }
    });
  }

  return next;
}

async function decryptSingle(value, { workspaceId, recordId, fieldName, keyManager }) {
  if (!isEncryptedPayload(value)) return value;
  const { keyId, keyVersion } = parseCiphertext(value);
  const dekBuffer = await keyManager.getDekByKeyId(keyId, keyVersion);
  return decryptField({
    ciphertext: value,
    dekBuffer,
    aadContext: { workspaceId, recordId, fieldName }
  });
}

export async function decryptTransactionRestrictedFields(txn, { workspaceId, keyManager }) {
  if (!keyManager || !workspaceId || !txn?.txnId) return txn;
  const next = {
    ...txn,
    merchant: { ...(txn.merchant || {}) }
  };

  if (isEncryptedPayload(next.note)) {
    next.note = await decryptSingle(next.note, {
      workspaceId,
      recordId: txn.txnId,
      fieldName: 'note',
      keyManager
    });
  }
  if (isEncryptedPayload(next.bankAccountLabel)) {
    next.bankAccountLabel = await decryptSingle(next.bankAccountLabel, {
      workspaceId,
      recordId: txn.txnId,
      fieldName: 'bank_account_label',
      keyManager
    });
  }
  if (isEncryptedPayload(next.merchant?.upiId)) {
    next.merchant.upiId = await decryptSingle(next.merchant.upiId, {
      workspaceId,
      recordId: txn.txnId,
      fieldName: 'merchant.upiId',
      keyManager
    });
  }

  return next;
}
