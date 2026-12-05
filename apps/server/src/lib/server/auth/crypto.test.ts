import { randomBytes } from 'node:crypto';
import { describe, expect, it } from 'vitest';
import { decryptSecret, encryptSecret, parseKey, randomToken, sha256 } from './crypto.ts';

describe('crypto', () => {
  it('erzeugt zufällige Tokens mit 256 Bit', () => {
    const t = randomToken();
    expect(t).toMatch(/^[A-Za-z0-9_-]{43}$/);
    expect(randomToken()).not.toBe(t);
  });

  it('hasht Tokens mit SHA-256', () => {
    expect(sha256('abc').toString('hex')).toBe(
      'ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad',
    );
  });

  it('verschlüsselt und entschlüsselt mit AES-256-GCM', () => {
    const key = randomBytes(32);
    const box = encryptSecret('GEHEIMNIS', key);
    expect(box.includes(Buffer.from('GEHEIMNIS'))).toBe(false);
    expect(decryptSecret(box, key)).toBe('GEHEIMNIS');
  });

  it('erkennt veränderte Daten und falsche Schlüssel', () => {
    const key = randomBytes(32);
    const box = encryptSecret('GEHEIMNIS', key);
    const kaputt = Buffer.from(box);
    kaputt[kaputt.length - 1]! ^= 1;
    expect(() => decryptSecret(kaputt, key)).toThrow();
    expect(() => decryptSecret(box, randomBytes(32))).toThrow();
  });

  it('lehnt einen gekürzten Tag ab', () => {
    const key = randomBytes(32);
    const box = encryptSecret('GEHEIMNIS', key);
    const kurz = Buffer.concat([box.subarray(0, 12), box.subarray(12, 16), box.subarray(28)]);
    expect(() => decryptSecret(kurz, key)).toThrow();
  });

  it('verlangt einen Schlüssel mit 32 Byte', () => {
    expect(parseKey(randomBytes(32).toString('base64')).length).toBe(32);
    expect(() => parseKey(randomBytes(16).toString('base64'))).toThrow(/32 Byte/);
  });
});
