import test from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import http from 'node:http';
import pg from 'pg';
import {
  encryptField,
  decryptField,
  CryptoIntegrityError,
  isEncryptedPayload
} from '../src/security/encryptionService.js';
import { createKmsProvider, ProductionKmsProvider } from '../src/security/kmsProvider.js';
import { KeyManager } from '../src/security/keyManager.js';
import {
  encryptTransactionRestrictedFields,
  decryptTransactionRestrictedFields
} from '../src/security/recordCrypto.js';
import { rotateAndReencryptWorkspace } from '../src/security/keyRotationWorker.js';
import { createApp } from '../src/app.js';
import { env } from '../src/config/env.js';

test('AES-256-GCM uses unique 96-bit nonces and enforces AAD & tag integrity', () => {
  const dek = crypto.randomBytes(32);
  const aad = { workspaceId: 'ws_a', recordId: 'txn_1', fieldName: 'note' };

  const c1 = encryptField({ plaintext: 'Secret note', dekBuffer: dek, keyId: 'k1', keyVersion: 1, aadContext: aad });
  const c2 = encryptField({ plaintext: 'Secret note', dekBuffer: dek, keyId: 'k1', keyVersion: 1, aadContext: aad });

  assert.ok(isEncryptedPayload(c1));
  assert.notEqual(c1, c2); // Unique random nonce each call
  assert.equal(decryptField({ ciphertext: c1, dekBuffer: dek, aadContext: aad }), 'Secret note');

  // Swapping workspaceId / recordId / fieldName in AAD must fail
  assert.throws(
    () => decryptField({ ciphertext: c1, dekBuffer: dek, aadContext: { workspaceId: 'ws_b', recordId: 'txn_1', fieldName: 'note' } }),
    CryptoIntegrityError
  );
  assert.throws(
    () => decryptField({ ciphertext: c1, dekBuffer: dek, aadContext: { workspaceId: 'ws_a', recordId: 'txn_2', fieldName: 'note' } }),
    CryptoIntegrityError
  );

  // Tampering ciphertext must fail
  const tampered = `${c1.slice(0, -4)}AAAA`;
  assert.throws(() => decryptField({ ciphertext: tampered, dekBuffer: dek, aadContext: aad }), CryptoIntegrityError);
});

test('ProductionKmsProvider fails closed when KMS credentials are missing', () => {
  assert.throws(() => new ProductionKmsProvider({ NODE_ENV: 'production' }), /fail-closed/);
  assert.throws(() => createKmsProvider({ NODE_ENV: 'production' }), /fail-closed/);
});

test('Envelope Encryption KeyManager supports DEK rotation, KEK rewrapping, and revocation', async () => {
  const km = new KeyManager({ kmsProvider: createKmsProvider({ NODE_ENV: 'test' }) });
  const k1 = await km.getOrCreateActiveDek('ws_velraj');
  assert.equal(k1.version, 1);

  const encV1 = await encryptTransactionRestrictedFields(
    { txnId: 't1', note: 'Supplier wire', bankAccountLabel: 'HDFC 9025', merchant: { name: 'Metro', upiId: 'metro@ok' } },
    { workspaceId: 'ws_velraj', keyManager: km }
  );
  assert.ok(isEncryptedPayload(encV1.note));
  assert.ok(isEncryptedPayload(encV1.bankAccountLabel));
  assert.ok(isEncryptedPayload(encV1.merchant.upiId));

  // Rotate DEK -> v2 active, v1 retired
  const k2 = await km.rotateWorkspaceDek('ws_velraj');
  assert.equal(k2.version, 2);

  // Old v1 ciphertext remains readable
  const decV1 = await decryptTransactionRestrictedFields(encV1, { workspaceId: 'ws_velraj', keyManager: km });
  assert.equal(decV1.note, 'Supplier wire');
  assert.equal(decV1.merchant.upiId, 'metro@ok');

  // KEK rotation rewraps DEKs cleanly
  const kekRes = await km.rewrapDeksForKekRotation('kek-v2');
  assert.equal(kekRes.rewrappedCount, 2);
  km.dekCache.clear();
  const decAfterKek = await decryptTransactionRestrictedFields(encV1, { workspaceId: 'ws_velraj', keyManager: km });
  assert.equal(decAfterKek.note, 'Supplier wire');

  // Revoking key blocks decryption
  await km.revokeKey(k1.keyId);
  await assert.rejects(
    () => decryptTransactionRestrictedFields(encV1, { workspaceId: 'ws_velraj', keyManager: km }),
    /revoked/
  );
});

test('Admin /system/keys/* endpoints enforce console:access and never expose key bytes', async () => {
  const { app, authService } = createApp();
  await authService.init();
  const server = app.listen(0);
  const { port } = server.address();
  const baseUrl = `http://127.0.0.1:${port}/api/v1`;

  try {
    const userLogin = await (await fetch(`${baseUrl}/auth/demo-login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ profileId: 'ramesh' })
    })).json();
    const userDenied = await fetch(`${baseUrl}/system/keys/status`, {
      headers: { Authorization: `Bearer ${userLogin.token}` }
    });
    assert.equal(userDenied.status, 403);

    const adminLogin = await (await fetch(`${baseUrl}/auth/demo-login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ profileId: 'admin' })
    })).json();
    const rotRes = await fetch(`${baseUrl}/system/keys/rotate`, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${adminLogin.token}`,
        'Content-Type': 'application/json'
      },
      body: JSON.stringify({ mode: 'dek', workspaceId: 'velraj', profileId: 'velraj' })
    });
    assert.equal(rotRes.status, 200);

    const statusRes = await fetch(`${baseUrl}/system/keys/status`, {
      headers: { Authorization: `Bearer ${adminLogin.token}` }
    });
    assert.equal(statusRes.status, 200);
    const statusBody = await statusRes.json();
    assert.ok(statusBody.keys.length >= 1);
    assert.equal('wrappedDek' in statusBody.keys[0], false);
    assert.equal('dekBuffer' in statusBody.keys[0], false);
  } finally {
    await new Promise((resolve) => server.close(resolve));
  }
});

test('Live PostgreSQL rotation encrypts restricted fields at rest while preserving queryable amounts', async () => {
  if (!env.DATABASE_URL) return;
  const pool = new pg.Pool({ connectionString: env.DATABASE_URL });
  const km = new KeyManager({ pool, kmsProvider: createKmsProvider({ NODE_ENV: 'test' }) });
  try {
    const res = await rotateAndReencryptWorkspace({
      pool,
      keyManager: km,
      workspaceId: 'ramesh',
      profileId: 'ramesh',
      batchSize: 10
    });
    assert.equal(res.status, 'completed');
    assert.ok(res.processedCount >= 1);

    // Verify raw DB stores enc:v1:... for merchant.upiId while keeping amount_paise numeric
    const rawRow = (
      await pool.query("SELECT amount_paise, merchant->>'upiId' AS enc_upi FROM finos_transactions WHERE profile_id = 'ramesh' LIMIT 1")
    ).rows[0];
    assert.ok(Number(rawRow.amount_paise) > 0);
    assert.ok(isEncryptedPayload(rawRow.enc_upi));
  } finally {
    await pool.end();
  }
});
