import { createCipheriv, createDecipheriv, randomBytes } from 'node:crypto';
import { AppError } from '../lib/core.js';

// Blob format: v1.<iv>.<tag>.<ciphertext>, each part base64url.
const VERSION = 'v1';
const ALGORITHM = 'aes-256-gcm';
const IV_BYTES = 12;
const TAG_BYTES = 16;

export function createVault(ctx) {
  const key = ctx.config.vaultKey;
  if (!Buffer.isBuffer(key) || key.length !== 32) throw new Error('config.vaultKey must be a 32-byte Buffer');

  function encrypt(text) {
    if (typeof text !== 'string') throw new TypeError('vault can only encrypt strings');
    const iv = randomBytes(IV_BYTES);
    const cipher = createCipheriv(ALGORITHM, key, iv, { authTagLength: TAG_BYTES });
    cipher.setAAD(Buffer.from(VERSION));
    const data = Buffer.concat([cipher.update(text, 'utf8'), cipher.final()]);
    return [VERSION, ...[iv, cipher.getAuthTag(), data].map((b) => b.toString('base64url'))].join('.');
  }

  function decrypt(blob) {
    try {
      const [version, ...parts] = blob.split('.');
      if (version !== VERSION || parts.length !== 3) throw new Error('unsupported format');
      const [iv, tag, data] = parts.map((p) => Buffer.from(p, 'base64url'));
      if (iv.length !== IV_BYTES) throw new Error('bad iv');
      // authTagLength makes setAuthTag reject truncated tags.
      const decipher = createDecipheriv(ALGORITHM, key, iv, { authTagLength: TAG_BYTES });
      decipher.setAAD(Buffer.from(version));
      decipher.setAuthTag(tag);
      return Buffer.concat([decipher.update(data), decipher.final()]).toString('utf8');
    } catch {
      // One generic error: no hint about key, format or content.
      throw new AppError(500, 'vault_decrypt_failed', 'Stored secret could not be decrypted');
    }
  }

  return { encrypt, decrypt };
}
