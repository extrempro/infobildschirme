import { createCipheriv, createDecipheriv, createHash, randomBytes } from 'node:crypto';

/** Random token for cookies and links (256 bit, base64url). */
export function randomToken(bytes = 32): string {
  return randomBytes(bytes).toString('base64url');
}

/** SHA-256 of a token; only this hash is stored in the database. */
export function sha256(value: string): Buffer {
  return createHash('sha256').update(value, 'utf8').digest();
}

const IV_LENGTH = 12;
const TAG_LENGTH = 16;

/** Parses the app key (Docker secret settings_key): base64 of exactly 32 bytes. */
export function parseKey(base64: string): Buffer {
  const key = Buffer.from(base64.trim(), 'base64');
  if (key.length !== 32) throw new Error('settings_key muss 32 Byte (base64) lang sein');
  return key;
}

/** AES-256-GCM; result is IV | tag | ciphertext. */
export function encryptSecret(plain: string, key: Buffer): Buffer {
  const iv = randomBytes(IV_LENGTH);
  const cipher = createCipheriv('aes-256-gcm', key, iv, { authTagLength: TAG_LENGTH });
  const data = Buffer.concat([cipher.update(plain, 'utf8'), cipher.final()]);
  return Buffer.concat([iv, cipher.getAuthTag(), data]);
}

export function decryptSecret(box: Buffer, key: Buffer): string {
  if (box.length <= IV_LENGTH + TAG_LENGTH) throw new Error('Verschlüsselter Wert ist zu kurz');
  const iv = box.subarray(0, IV_LENGTH);
  const tag = box.subarray(IV_LENGTH, IV_LENGTH + TAG_LENGTH);
  // Fixed tag length: a shortened tag would weaken the integrity check.
  const decipher = createDecipheriv('aes-256-gcm', key, iv, { authTagLength: TAG_LENGTH });
  decipher.setAuthTag(tag);
  return Buffer.concat([
    decipher.update(box.subarray(IV_LENGTH + TAG_LENGTH)),
    decipher.final(),
  ]).toString('utf8');
}
