import type { Pool, PoolClient } from 'pg';
import { randomToken, sha256 } from './crypto.ts';

export type VorgangsArt = 'sso' | 'zweiter_faktor' | 'einladung' | 'konto';

export interface Vorgang<T> {
  benutzerId: string | null;
  daten: T;
}

type Db = Pool | PoolClient;

/** Starts a login step; the returned token goes into an HttpOnly cookie. */
export async function createVorgang<T extends object>(
  db: Db,
  art: VorgangsArt,
  benutzerId: string | null,
  daten: T,
  ttlMs: number,
): Promise<string> {
  const token = randomToken();
  await db.query('DELETE FROM anmeldevorgaenge WHERE laeuft_ab < now()');
  await db.query(
    `INSERT INTO anmeldevorgaenge (token_hash, art, benutzer_id, daten, laeuft_ab)
     VALUES ($1, $2, $3, $4, now() + make_interval(secs => $5))`,
    [sha256(token), art, benutzerId, JSON.stringify(daten), Math.round(ttlMs / 1000)],
  );
  return token;
}

export async function loadVorgang<T>(
  db: Db,
  token: string | undefined,
  art: VorgangsArt,
): Promise<Vorgang<T> | null> {
  if (!token) return null;
  const { rows } = await db.query<{ benutzer_id: string | null; daten: T }>(
    `SELECT benutzer_id, daten FROM anmeldevorgaenge
      WHERE token_hash = $1 AND art = $2 AND laeuft_ab > now()`,
    [sha256(token), art],
  );
  const row = rows[0];
  return row ? { benutzerId: row.benutzer_id, daten: row.daten } : null;
}

export async function updateVorgang<T extends object>(db: Db, token: string, daten: T) {
  await db.query('UPDATE anmeldevorgaenge SET daten = $2 WHERE token_hash = $1', [
    sha256(token),
    JSON.stringify(daten),
  ]);
}

export async function deleteVorgang(db: Db, token: string | undefined): Promise<void> {
  if (!token) return;
  await db.query('DELETE FROM anmeldevorgaenge WHERE token_hash = $1', [sha256(token)]);
}
