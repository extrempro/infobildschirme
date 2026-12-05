import type { Pool } from 'pg';
import { writeAudit } from '../audit.ts';
import type { NewPasskey } from './webauthn.ts';

export class KontoFehler extends Error {}

async function zaehleFaktoren(pool: Pool, benutzerId: string): Promise<number> {
  const { rows } = await pool.query<{ n: number }>(
    `SELECT (SELECT count(*) FROM passkeys WHERE benutzer_id = $1)::int
          + (SELECT count(*) FROM totp WHERE benutzer_id = $1)::int AS n`,
    [benutzerId],
  );
  return rows[0]?.n ?? 0;
}

const audit = (
  pool: Pool,
  benutzer: { id: string; anzeigename: string },
  aktion: string,
  methode: string,
  ip: string | null,
) =>
  writeAudit(pool, {
    benutzer,
    modul: 'konto',
    aktion,
    objekt: benutzer.id,
    ergebnis: 'ok',
    details: { methode },
    ip,
  });

export async function addPasskey(
  pool: Pool,
  benutzer: { id: string; anzeigename: string },
  passkey: NewPasskey,
  name: string,
  ip: string | null,
): Promise<void> {
  await pool.query(
    `INSERT INTO passkeys (id, benutzer_id, public_key, zaehler, transports, name)
     VALUES ($1, $2, $3, $4, $5, $6)`,
    [passkey.id, benutzer.id, passkey.publicKey, passkey.counter, passkey.transports, name],
  );
  await audit(pool, benutzer, 'zweiter_faktor_hinzugefuegt', 'passkey', ip);
}

export async function addTotp(
  pool: Pool,
  benutzer: { id: string; anzeigename: string },
  geheimnis: Buffer,
  schritt: number,
  ip: string | null,
): Promise<void> {
  const res = await pool.query(
    `INSERT INTO totp (benutzer_id, geheimnis, letzter_schritt) VALUES ($1, $2, $3)
     ON CONFLICT (benutzer_id) DO NOTHING`,
    [benutzer.id, geheimnis, schritt],
  );
  if (res.rowCount === 0) throw new KontoFehler('Eine Authenticator-App ist schon eingerichtet.');
  await audit(pool, benutzer, 'zweiter_faktor_hinzugefuegt', 'totp', ip);
}

/** Removes a factor; at least one must remain (second factor is mandatory, spec 5.2). */
export async function removeFaktor(
  pool: Pool,
  benutzer: { id: string; anzeigename: string },
  faktor: { art: 'passkey'; id: string } | { art: 'totp' },
  ip: string | null,
): Promise<void> {
  if ((await zaehleFaktoren(pool, benutzer.id)) <= 1) {
    throw new KontoFehler(
      'Du brauchst mindestens einen zweiten Faktor. Richte erst einen weiteren ein.',
    );
  }
  const res =
    faktor.art === 'passkey'
      ? await pool.query('DELETE FROM passkeys WHERE id = $1 AND benutzer_id = $2', [
          faktor.id,
          benutzer.id,
        ])
      : await pool.query('DELETE FROM totp WHERE benutzer_id = $1', [benutzer.id]);
  if (res.rowCount === 0) throw new KontoFehler('Diesen Faktor gibt es nicht mehr.');
  await audit(pool, benutzer, 'zweiter_faktor_entfernt', faktor.art, ip);
}
