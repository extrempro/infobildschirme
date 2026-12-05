import { argon2, randomBytes, timingSafeEqual } from 'node:crypto';

// Argon2id with Node's built-in implementation (no extra dependency).
// Parameters: RFC 9106, second recommended option (64 MiB, 3 passes, 4 lanes).
export const ARGON2_PARAMS = Object.freeze({ memory: 65_536, passes: 3, parallelism: 4 });
const TAG_LENGTH = 32;
const SALT_LENGTH = 16;

export const PASSWORD_MIN = 12;
export const PASSWORD_MAX = 128;

interface Params {
  memory: number;
  passes: number;
  parallelism: number;
}

function derive(password: string, salt: Buffer, p: Params, tagLength: number): Promise<Buffer> {
  return new Promise((resolve, reject) => {
    argon2(
      'argon2id',
      {
        message: Buffer.from(password.normalize('NFC'), 'utf8'),
        nonce: salt,
        memory: p.memory,
        passes: p.passes,
        parallelism: p.parallelism,
        tagLength,
      },
      (err, key) => (err ? reject(err) : resolve(key)),
    );
  });
}

const b64 = (b: Buffer) => b.toString('base64').replace(/=+$/, '');

/** Hash in PHC format: $argon2id$v=19$m=…,t=…,p=…$salt$hash */
export async function hashPassword(password: string, params: Params = ARGON2_PARAMS) {
  const salt = randomBytes(SALT_LENGTH);
  const hash = await derive(password, salt, params, TAG_LENGTH);
  return `$argon2id$v=19$m=${params.memory},t=${params.passes},p=${params.parallelism}$${b64(salt)}$${b64(hash)}`;
}

const PHC = /^\$argon2id\$v=19\$m=(\d+),t=(\d+),p=(\d+)\$([A-Za-z0-9+/]+)\$([A-Za-z0-9+/]+)$/;

export function parseHash(phc: string): { params: Params; salt: Buffer; hash: Buffer } | null {
  const m = PHC.exec(phc);
  if (!m) return null;
  const params = { memory: Number(m[1]), passes: Number(m[2]), parallelism: Number(m[3]) };
  if (params.memory < 8 || params.passes < 1 || params.parallelism < 1) return null;
  return { params, salt: Buffer.from(m[4]!, 'base64'), hash: Buffer.from(m[5]!, 'base64') };
}

export async function verifyPassword(password: string, phc: string): Promise<boolean> {
  const parsed = parseHash(phc);
  if (!parsed || parsed.hash.length < 16) return false;
  const candidate = await derive(password, parsed.salt, parsed.params, parsed.hash.length);
  return timingSafeEqual(candidate, parsed.hash);
}

/** True if the stored hash uses weaker parameters than the current ones. */
export function needsRehash(phc: string, params: Params = ARGON2_PARAMS): boolean {
  const parsed = parseHash(phc);
  if (!parsed) return true;
  return (
    parsed.params.memory < params.memory ||
    parsed.params.passes < params.passes ||
    parsed.params.parallelism !== params.parallelism
  );
}

let dummy: Promise<string> | undefined;

/** Verifies against a fixed hash so that unknown accounts take as long as known ones. */
export async function verifyDummy(password: string): Promise<false> {
  dummy ??= hashPassword(randomBytes(16).toString('hex'));
  await verifyPassword(password, await dummy);
  return false;
}

/** Password rule (ASVS: length only, no composition rules). Returns an error text or null. */
export function checkPasswordRule(password: string): string | null {
  const length = [...password].length;
  if (length < PASSWORD_MIN) return `Das Passwort braucht mindestens ${PASSWORD_MIN} Zeichen.`;
  if (length > PASSWORD_MAX) return `Das Passwort darf höchstens ${PASSWORD_MAX} Zeichen haben.`;
  return null;
}
