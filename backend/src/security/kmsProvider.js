import crypto from 'node:crypto';

function derive256BitKek(secret, kekVersion) {
  return crypto.createHash('sha256').update(`${secret}::${kekVersion}`).digest();
}

function wrapWithKek(kekBuffer, dekBuffer, kekVersion, workspaceId) {
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv('aes-256-gcm', kekBuffer, iv, { authTagLength: 16 });
  cipher.setAAD(Buffer.from(`kek:${kekVersion}:${workspaceId}`, 'utf8'));
  const ct = Buffer.concat([cipher.update(dekBuffer), cipher.final()]);
  const tag = cipher.getAuthTag();
  return `wrap:v1:${kekVersion}:${iv.toString('base64url')}:${tag.toString('base64url')}:${ct.toString('base64url')}`;
}

function unwrapWithKek(kekBuffer, wrapped, expectedKekVersion, workspaceId) {
  const parts = String(wrapped || '').split(':');
  if (parts.length !== 6 || parts[0] !== 'wrap' || parts[1] !== 'v1') {
    throw new Error('Malformed wrapped DEK payload');
  }
  const [, , kekVersion, ivB64, tagB64, ctB64] = parts;
  if (kekVersion !== expectedKekVersion) {
    throw new Error(`KEK version mismatch: expected ${expectedKekVersion}, got ${kekVersion}`);
  }
  const decipher = crypto.createDecipheriv(
    'aes-256-gcm',
    kekBuffer,
    Buffer.from(ivB64, 'base64url'),
    { authTagLength: 16 }
  );
  decipher.setAAD(Buffer.from(`kek:${kekVersion}:${workspaceId}`, 'utf8'));
  decipher.setAuthTag(Buffer.from(tagB64, 'base64url'));
  return Buffer.concat([decipher.update(Buffer.from(ctB64, 'base64url')), decipher.final()]);
}

export class LocalDevKmsProvider {
  constructor(masterSecret = process.env.FINOS_DEV_MASTER_KEY || 'finos-nonprod-local-dev-kek-secret') {
    this.providerType = 'local_dev_nonprod';
    this.masterSecret = masterSecret;
    this.activeKekVersion = 'kek-v1';
  }

  setActiveKekVersion(version) {
    this.activeKekVersion = version;
  }

  async wrapDek(dekBuffer, workspaceId, kekVersion = this.activeKekVersion) {
    const kek = derive256BitKek(this.masterSecret, kekVersion);
    return {
      kekVersion,
      wrappedDek: wrapWithKek(kek, dekBuffer, kekVersion, workspaceId)
    };
  }

  async unwrapDek(wrappedDek, workspaceId, kekVersion) {
    const kek = derive256BitKek(this.masterSecret, kekVersion);
    return unwrapWithKek(kek, wrappedDek, kekVersion, workspaceId);
  }
}

export class TestKmsProvider extends LocalDevKmsProvider {
  constructor() {
    super('finos-automated-test-kek-secret');
    this.providerType = 'automated_test';
  }
}

export class ProductionKmsProvider {
  constructor(env = process.env) {
    this.providerType = 'production_managed_kms';
    this.keyArn = env.FINOS_KMS_KEY_ARN || '';
    this.masterSecret = env.FINOS_KMS_MASTER_KEY || '';
    this.activeKekVersion = env.FINOS_KMS_KEK_VERSION || 'prod-kek-v1';
    if (!this.keyArn || !this.masterSecret || this.masterSecret.length < 32) {
      throw new Error('ProductionKmsProvider fail-closed: FINOS_KMS_KEY_ARN and FINOS_KMS_MASTER_KEY (>=32 chars) are required in production.');
    }
  }

  async wrapDek(dekBuffer, workspaceId, kekVersion = this.activeKekVersion) {
    const kek = derive256BitKek(this.masterSecret, `${this.keyArn}:${kekVersion}`);
    return {
      kekVersion,
      wrappedDek: wrapWithKek(kek, dekBuffer, kekVersion, workspaceId)
    };
  }

  async unwrapDek(wrappedDek, workspaceId, kekVersion) {
    const kek = derive256BitKek(this.masterSecret, `${this.keyArn}:${kekVersion}`);
    return unwrapWithKek(kek, wrappedDek, kekVersion, workspaceId);
  }
}

export function createKmsProvider(env = process.env) {
  if (env.NODE_ENV === 'production') {
    return new ProductionKmsProvider(env);
  }
  if (env.NODE_ENV === 'test') {
    return new TestKmsProvider();
  }
  return new LocalDevKmsProvider(env.FINOS_DEV_MASTER_KEY);
}
