# FinNest (FinOS) — Envelope Encryption & Key Management

## 1. Key Hierarchy
- **Key Encryption Key (KEK):** Managed by `KmsProvider` ([kmsProvider.js](file:///home/luckycelestial/Pavithran/G-Pay/backend/src/security/kmsProvider.js)):
  - `LocalDevKmsProvider` (`local_dev_nonprod` — explicit non-production dev secret).
  - `TestKmsProvider` (`automated_test` — isolated test key).
  - `ProductionKmsProvider` (`production_managed_kms` — **fails closed** in `NODE_ENV=production` if `FINOS_KMS_KEY_ARN` or `FINOS_KMS_MASTER_KEY` is missing).
- **Data Encryption Key (DEK):** 256-bit workspace-scoped keys stored **wrapped only** in PostgreSQL `finos_encryption_keys` (`wrapped_dek`, `key_version`, `kek_version`, `status`), cached in a bounded 5-minute TTL LRU (`maxCache = 200`) inside [keyManager.js](file:///home/luckycelestial/Pavithran/G-Pay/backend/src/security/keyManager.js). Unwrapped DEKs are never written to PostgreSQL, Neo4j, logs, or API responses.

## 2. Ciphertext Format & AAD Binding
- **Format:** `enc:v1:<keyId>:<keyVersion>:<ivB64>:<tagB64>:<ctB64>`
- **Algorithm:** `aes-256-gcm` with unique 96-bit random nonces (`crypto.randomBytes(12)`) and 128-bit authentication tags.
- **AAD:** Deterministic canonical JSON of `{ workspaceId, recordId, fieldName, schemaVersion }`, preventing ciphertext copy/swap across records or workspaces.

## 3. Rotation & Emergency Compromise
- **DEK Rotation (`rotateAndReencryptWorkspace`):** Mints `v(n+1)`, marks `v(n)` as `retired` (keeping old ciphertexts readable), and migrates rows in bounded idempotent batches tracked in `finos_key_rotation_jobs`.
- **KEK Rotation (`rewrapDeksForKekRotation`):** Rewraps all non-revoked DEKs under `newKekVersion` without re-encrypting every transaction row.
- **Emergency Compromise:** Call `keyManager.revokeKey(keyId)` (clears cache immediately and blocks decryption with that key) followed by KEK/DEK rotation.
- **Node.js Runtime Limitation:** While in the 5-minute TTL cache, unwrapped `Buffer` DEKs reside in Node.js heap memory until cache eviction/GC; production deployments should pair with OS memory limits, disabled core dumps, and managed KMS hardware boundaries.
