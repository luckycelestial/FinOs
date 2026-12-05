import crypto from 'node:crypto';

const ALGORITHM = 'aes-256-gcm';
const KEY_BYTES = 32; // 256-bit DEK
const IV_BYTES = 12; // 96-bit nonce
const TAG_BYTES = 16; // 128-bit auth tag
const PREFIX = 'enc:v1';

export class CryptoIntegrityError extends Error {
  constructor(message) {
    super(message);
    this.name = 'CryptoIntegrityError';
    this.statusCode = 500;
  }
}

export function isEncryptedPayload(value) {
  return typeof value === 'string' && value.startsWith(`${PREFIX}:`);
}

export function buildAad({ workspaceId, recordId, fieldName, schemaVersion = 'v1' }) {
  if (!workspaceId || !recordId || !fieldName) {
    throw new CryptoIntegrityError('AAD requires workspaceId, recordId, and fieldName');
  }
  return Buffer.from(
    JSON.stringify({
      w: String(workspaceId),
      r: String(recordId),
      f: String(fieldName),
      s: String(schemaVersion)
    }),
    'utf8'
  );
}

export function parseCiphertext(ciphertext) {
  if (!isEncryptedPayload(ciphertext)) {
    throw new CryptoIntegrityError('Invalid ciphertext format: missing enc:v1 prefix');
  }
  const parts = ciphertext.split(':');
  if (parts.length !== 7) {
    throw new CryptoIntegrityError('Malformed ciphertext segment count');
  }
  const [, , keyId, versionStr, ivB64, tagB64, ctB64] = parts;
  const keyVersion = Number(versionStr);
  if (!keyId || !Number.isInteger(keyVersion) || keyVersion < 1) {
    throw new CryptoIntegrityError('Invalid keyId or keyVersion in ciphertext');
  }
  const iv = Buffer.from(ivB64, 'base64url');
  const tag = Buffer.from(tagB64, 'base64url');
  const ct = Buffer.from(ctB64, 'base64url');
  if (iv.length !== IV_BYTES || tag.length !== TAG_BYTES) {
    throw new CryptoIntegrityError('Invalid nonce or authentication tag length');
  }
  return { keyId, keyVersion, iv, tag, ct };
}

export function encryptField({ plaintext, dekBuffer, keyId, keyVersion = 1, aadContext }) {
  if (plaintext === null || plaintext === undefined) return null;
  if (!Buffer.isBuffer(dekBuffer) || dekBuffer.length !== KEY_BYTES) {
    throw new CryptoIntegrityError('DEK must be a 256-bit (32-byte) Buffer');
  }
  const iv = crypto.randomBytes(IV_BYTES);
  const aad = buildAad(aadContext);
  const cipher = crypto.createCipheriv(ALGORITHM, dekBuffer, iv, { authTagLength: TAG_BYTES });
  cipher.setAAD(aad);
  const encrypted = Buffer.concat([cipher.update(String(plaintext), 'utf8'), cipher.final()]);
  const tag = cipher.getAuthTag();

  return [
    PREFIX,
    keyId,
    String(keyVersion),
    iv.toString('base64url'),
    tag.toString('base64url'),
    encrypted.toString('base64url')
  ].join(':');
}

export function decryptField({ ciphertext, dekBuffer, aadContext }) {
  if (ciphertext === null || ciphertext === undefined) return null;
  if (!Buffer.isBuffer(dekBuffer) || dekBuffer.length !== KEY_BYTES) {
    throw new CryptoIntegrityError('DEK must be a 256-bit (32-byte) Buffer');
  }
  const { iv, tag, ct } = parseCiphertext(ciphertext);
  const aad = buildAad(aadContext);
  try {
    const decipher = crypto.createDecipheriv(ALGORITHM, dekBuffer, iv, { authTagLength: TAG_BYTES });
    decipher.setAAD(aad);
    decipher.setAuthTag(tag);
    const decrypted = Buffer.concat([decipher.update(ct), decipher.final()]);
    return decrypted.toString('utf8');
  } catch (_err) {
    throw new CryptoIntegrityError('AES-256-GCM decryption failed: authentication tag or AAD mismatch');
  }
}
