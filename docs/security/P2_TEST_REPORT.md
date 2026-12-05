# FinNest (FinOS) — Security Phase 2 Test Report

**Test Suite:** [encryptionPhase2.test.js](file:///home/luckycelestial/Pavithran/G-Pay/backend/tests/encryptionPhase2.test.js)  
**Full Suite Command:** `cd backend && npm test` (44/44 passed) + `node --test tests/frontendIntegration.test.js` (7/7 passed)

## Verified Cryptographic & Key Management Controls
1. **Unique 96-bit Nonces:** Encrypting identical plaintext twice produces distinct `enc:v1:...` ciphertexts.
2. **AAD Context Integrity:** Swapping `workspaceId` or `recordId` throws `CryptoIntegrityError` with zero plaintext fallback.
3. **Auth Tag Tampering:** Modifying ciphertext/tag bytes throws `CryptoIntegrityError`.
4. **Fail-Closed Production KMS:** `ProductionKmsProvider` throws immediately if `NODE_ENV=production` without `FINOS_KMS_KEY_ARN` and `FINOS_KMS_MASTER_KEY`.
5. **DEK Rotation & Backward Readability:** Rotating `v1 -> v2` retires `v1` while keeping `v1` ciphertexts readable.
6. **KEK Rotation (`rewrapDeksForKekRotation`):** Rewraps DEKs to `kek-v2` and successfully decrypts after cache clear.
7. **Key Revocation:** Revoking a DEK immediately blocks subsequent decryption.
8. **Admin Key Endpoints (`/system/keys/status`, `/system/keys/rotate`):** Enforces `console:access` (`403` for normal user, `200` for `infra_admin`) and never exposes `wrappedDek` or `dekBuffer`.
9. **Live PostgreSQL Rotation:** `rotateAndReencryptWorkspace` encrypted `ramesh` rows in `finos_transactions` (`enc:v1:...` in `merchant->>'upiId'`) while keeping `amount_paise` numeric and queryable.
