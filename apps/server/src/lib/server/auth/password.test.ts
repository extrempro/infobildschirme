import { describe, expect, it } from 'vitest';
import {
  checkPasswordRule,
  hashPassword,
  needsRehash,
  parseHash,
  verifyDummy,
  verifyPassword,
} from './password.ts';

const FAST = { memory: 1024, passes: 1, parallelism: 1 };

describe('Passwörter (Argon2id)', () => {
  it('erzeugt einen PHC-Hash, der das richtige Passwort annimmt und falsche ablehnt', async () => {
    const hash = await hashPassword('ein langer satz als passwort', FAST);
    expect(hash).toMatch(/^\$argon2id\$v=19\$m=1024,t=1,p=1\$[A-Za-z0-9+/]+\$[A-Za-z0-9+/]+$/);
    expect(await verifyPassword('ein langer satz als passwort', hash)).toBe(true);
    expect(await verifyPassword('ein langer satz als Passwort', hash)).toBe(false);
  });

  it('verwendet für jedes Passwort ein neues Salz', async () => {
    const a = await hashPassword('gleiches passwort 123', FAST);
    const b = await hashPassword('gleiches passwort 123', FAST);
    expect(a).not.toBe(b);
  });

  it('behandelt Unicode-Schreibweisen gleich (NFC)', async () => {
    const hash = await hashPassword('Bühnenbildner sein', FAST);
    expect(await verifyPassword('Bühnenbildner sein', hash)).toBe(true);
  });

  it('lehnt kaputte Hashes ab', async () => {
    expect(parseHash('$argon2i$v=19$m=1,t=1,p=1$aa$bb')).toBeNull();
    expect(await verifyPassword('x', 'kein hash')).toBe(false);
  });

  it('erkennt schwächere Parameter', async () => {
    const hash = await hashPassword('passwort passwort', FAST);
    expect(needsRehash(hash)).toBe(true);
    expect(needsRehash(hash, FAST)).toBe(false);
  });

  it('prüft gegen einen Platzhalter, wenn es kein Konto gibt', async () => {
    expect(await verifyDummy('irgendwas')).toBe(false);
  });

  it('verlangt 12 bis 128 Zeichen, sonst keine Regeln', () => {
    expect(checkPasswordRule('kurz')).toMatch(/mindestens 12/);
    expect(checkPasswordRule('a'.repeat(129))).toMatch(/höchstens 128/);
    expect(checkPasswordRule('nur kleine buchstaben')).toBeNull();
    expect(checkPasswordRule('😀'.repeat(12))).toBeNull();
  });
});
