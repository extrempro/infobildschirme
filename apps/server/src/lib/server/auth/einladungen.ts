import type { Pool, PoolClient } from 'pg';
import { writeAudit } from '../audit.ts';
import { randomToken, sha256 } from './crypto.ts';
import type { BereichsRolle } from './rights.ts';
import type { NewPasskey } from './webauthn.ts';

/** Invitation links are valid for 7 days (spec 5.2). */
export const EINLADUNG_MS = 7 * 24 * 60 * 60_000;
/** Time to finish password and second factor after opening the link. */
export const EINRICHTEN_MS = 30 * 60_000;

/** Data of the setup step (password hash and pending TOTP secret, encrypted). */
export interface EinrichtenDaten {
  einladungId: string;
  email: string;
  anzeigename: string;
  passwortHash: string;
  totpGeheimnis: string;
  challenge?: string;
}

export interface Handelnd {
  id: string;
  anzeigename: string;
}

export class EinladungsFehler extends Error {}

/**
 * Creates a local account with one area role and an invitation link.
 * Must run inside a transaction with full access (role assignments are behind RLS).
 */
export async function createInvitation(
  client: PoolClient,
  input: { anzeigename: string; email: string; rolle: BereichsRolle; bereichId: string },
  von: Handelnd,
  ip: string | null,
): Promise<{ token: string; benutzerId: string }> {
  const email = input.email.trim().toLowerCase();
  const exists = await client.query("SELECT 1 FROM benutzer WHERE art = 'lokal' AND email = $1", [
    email,
  ]);
  if (exists.rowCount)
    throw new EinladungsFehler('Für diese E-Mail-Adresse gibt es schon ein lokales Konto.');

  const { rows } = await client.query<{ id: string }>(
    "INSERT INTO benutzer (art, anzeigename, email) VALUES ('lokal', $1, $2) RETURNING id",
    [input.anzeigename.trim(), email],
  );
  const benutzerId = rows[0]!.id;
  await client.query(
    `INSERT INTO rollen_zuweisungen (benutzer_id, rolle, bereich_id, quelle)
     VALUES ($1, $2, $3, 'einladung')`,
    [benutzerId, input.rolle, input.bereichId],
  );
  const token = randomToken();
  await client.query(
    `INSERT INTO einladungen (token_hash, benutzer_id, art, erstellt_von, laeuft_ab)
     VALUES ($1, $2, 'neu', $3, now() + make_interval(secs => $4))`,
    [sha256(token), benutzerId, von.id, EINLADUNG_MS / 1000],
  );
  await writeAudit(client, {
    benutzer: von,
    bereichId: input.bereichId,
    modul: 'benutzer',
    aktion: 'eingeladen',
    objekt: benutzerId,
    ergebnis: 'ok',
    details: { rolle: input.rolle, bereich_id: input.bereichId },
    ip,
  });
  return { token, benutzerId };
}

/**
 * „Passwort vergessen“ in v1 (spec 5.2): the IT resets access. Password, passkeys, TOTP
 * and sessions are removed; the person gets a new link and sets everything up again.
 */
export async function resetAccess(
  client: PoolClient,
  benutzerId: string,
  von: Handelnd,
  ip: string | null,
): Promise<string> {
  const { rows } = await client.query<{ id: string }>(
    "UPDATE benutzer SET passwort_hash = NULL, fehlversuche = 0, gesperrt_bis = NULL WHERE id = $1 AND art = 'lokal' RETURNING id",
    [benutzerId],
  );
  if (!rows[0]) throw new EinladungsFehler('Nur lokale Konten lassen sich zurücksetzen.');
  await client.query('DELETE FROM passkeys WHERE benutzer_id = $1', [benutzerId]);
  await client.query('DELETE FROM totp WHERE benutzer_id = $1', [benutzerId]);
  await client.query('DELETE FROM sitzungen WHERE benutzer_id = $1', [benutzerId]);
  await client.query(
    'UPDATE einladungen SET widerrufen_am = now() WHERE benutzer_id = $1 AND angenommen_am IS NULL AND widerrufen_am IS NULL',
    [benutzerId],
  );
  const token = randomToken();
  await client.query(
    `INSERT INTO einladungen (token_hash, benutzer_id, art, erstellt_von, laeuft_ab)
     VALUES ($1, $2, 'zuruecksetzen', $3, now() + make_interval(secs => $4))`,
    [sha256(token), benutzerId, von.id, EINLADUNG_MS / 1000],
  );
  await writeAudit(client, {
    benutzer: von,
    modul: 'benutzer',
    aktion: 'zugang_zurueckgesetzt',
    objekt: benutzerId,
    ergebnis: 'ok',
    ip,
  });
  return token;
}

export async function revokeInvitation(
  client: PoolClient,
  einladungId: string,
  von: Handelnd,
  ip: string | null,
): Promise<boolean> {
  const { rows } = await client.query<{ benutzer_id: string }>(
    `UPDATE einladungen SET widerrufen_am = now()
      WHERE id = $1 AND angenommen_am IS NULL AND widerrufen_am IS NULL
      RETURNING benutzer_id`,
    [einladungId],
  );
  if (!rows[0]) return false;
  await writeAudit(client, {
    benutzer: von,
    modul: 'benutzer',
    aktion: 'einladung_widerrufen',
    objekt: rows[0].benutzer_id,
    ergebnis: 'ok',
    ip,
  });
  return true;
}

export interface OffeneEinladung {
  id: string;
  benutzerId: string;
  art: 'neu' | 'zuruecksetzen';
  anzeigename: string;
  email: string;
}

/** Valid (not expired, used or revoked) invitation for a link token. */
export async function findInvitation(
  db: Pool | PoolClient,
  token: string,
): Promise<OffeneEinladung | null> {
  if (!/^[A-Za-z0-9_-]{43}$/.test(token)) return null;
  const { rows } = await db.query<{
    id: string;
    benutzer_id: string;
    art: 'neu' | 'zuruecksetzen';
    anzeigename: string;
    email: string;
  }>(
    `SELECT e.id, e.benutzer_id, e.art, b.anzeigename, b.email
       FROM einladungen e JOIN benutzer b ON b.id = e.benutzer_id
      WHERE e.token_hash = $1 AND e.laeuft_ab > now()
        AND e.angenommen_am IS NULL AND e.widerrufen_am IS NULL AND b.aktiv`,
    [sha256(token)],
  );
  const r = rows[0];
  return r
    ? {
        id: r.id,
        benutzerId: r.benutzer_id,
        art: r.art,
        anzeigename: r.anzeigename,
        email: r.email,
      }
    : null;
}

export type Faktor =
  | { art: 'totp'; geheimnis: Buffer; schritt: number }
  | { art: 'passkey'; passkey: NewPasskey; name: string };

/**
 * Finishes an invitation: password and first second factor are stored together, so an
 * account never exists with a password but without a second factor.
 */
export async function completeInvitation(
  pool: Pool,
  input: { einladungId: string; benutzerId: string; passwortHash: string; faktor: Faktor },
  ip: string | null,
): Promise<{ id: string; anzeigename: string }> {
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    const { rows } = await client.query<{ anzeigename: string }>(
      `UPDATE einladungen e SET angenommen_am = now()
         FROM benutzer b
        WHERE e.id = $1 AND e.benutzer_id = $2 AND b.id = e.benutzer_id
          AND e.laeuft_ab > now() AND e.angenommen_am IS NULL AND e.widerrufen_am IS NULL
        RETURNING b.anzeigename`,
      [input.einladungId, input.benutzerId],
    );
    if (!rows[0]) throw new EinladungsFehler('Die Einladung ist nicht mehr gültig.');
    await client.query(
      'UPDATE benutzer SET passwort_hash = $2, fehlversuche = 0, gesperrt_bis = NULL, letzte_anmeldung = now() WHERE id = $1',
      [input.benutzerId, input.passwortHash],
    );
    const f = input.faktor;
    if (f.art === 'totp') {
      await client.query(
        `INSERT INTO totp (benutzer_id, geheimnis, letzter_schritt) VALUES ($1, $2, $3)
         ON CONFLICT (benutzer_id) DO UPDATE SET geheimnis = EXCLUDED.geheimnis,
           letzter_schritt = EXCLUDED.letzter_schritt, erstellt_am = now()`,
        [input.benutzerId, f.geheimnis, f.schritt],
      );
    } else {
      await client.query(
        `INSERT INTO passkeys (id, benutzer_id, public_key, zaehler, transports, name)
         VALUES ($1, $2, $3, $4, $5, $6)`,
        [
          f.passkey.id,
          input.benutzerId,
          f.passkey.publicKey,
          f.passkey.counter,
          f.passkey.transports,
          f.name,
        ],
      );
    }
    const benutzer = { id: input.benutzerId, anzeigename: rows[0].anzeigename };
    await writeAudit(client, {
      benutzer,
      modul: 'benutzer',
      aktion: 'einladung_angenommen',
      objekt: input.benutzerId,
      ergebnis: 'ok',
      details: { zweiter_faktor: f.art },
      ip,
    });
    await client.query('COMMIT');
    return benutzer;
  } catch (err) {
    await client.query('ROLLBACK').catch(() => undefined);
    throw err;
  } finally {
    client.release();
  }
}
