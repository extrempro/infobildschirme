import type { Pool, PoolClient } from 'pg';
import type { AuthenticationResponseJSON } from '@simplewebauthn/server';
import { writeAudit } from '../audit.ts';
import { decryptSecret } from './crypto.ts';
import { hashPassword, needsRehash, verifyDummy, verifyPassword } from './password.ts';
import { checkTotp } from './totp.ts';
import { verifyAuthentication, type RelyingParty, type StoredPasskey } from './webauthn.ts';

/** Spec 5.2: after 3 failed second-factor attempts the account is locked for 15 minutes. */
export const MAX_FEHLVERSUCHE = 3;
export const SPERRE_MS = 15 * 60_000;
/** Time for the second step after the password. */
export const ZWEITER_FAKTOR_MS = 10 * 60_000;

/** Data of the login step between password and second factor. */
export interface ZweiterFaktorDaten {
  weiter: string;
  anzeigename: string;
  challenge?: string;
}

export interface Methoden {
  passkey: boolean;
  totp: boolean;
}

export type PasswortErgebnis =
  | { ok: true; benutzer: { id: string; anzeigename: string }; methoden: Methoden }
  | { ok: false; grund: 'falsch' }
  | { ok: false; grund: 'gesperrt'; bis: Date };

export async function loadMethoden(db: Pool | PoolClient, benutzerId: string): Promise<Methoden> {
  const { rows } = await db.query<{ passkey: boolean; totp: boolean }>(
    `SELECT EXISTS (SELECT 1 FROM passkeys WHERE benutzer_id = $1) AS passkey,
            EXISTS (SELECT 1 FROM totp WHERE benutzer_id = $1) AS totp`,
    [benutzerId],
  );
  return rows[0] ?? { passkey: false, totp: false };
}

/**
 * First step of a local login. The answer does not reveal whether an account exists:
 * unknown e-mail, wrong password and missing setup all give „falsch“. The lock is only
 * shown after the correct password.
 */
export async function checkPassword(
  pool: Pool,
  email: string,
  password: string,
  ip: string | null,
): Promise<PasswortErgebnis> {
  const { rows } = await pool.query<{
    id: string;
    anzeigename: string;
    passwort_hash: string | null;
    gesperrt_bis: Date | null;
  }>(
    `SELECT id, anzeigename, passwort_hash, gesperrt_bis FROM benutzer
      WHERE art = 'lokal' AND aktiv AND email = $1`,
    [email.trim().toLowerCase()],
  );
  const row = rows[0];
  const ok = row?.passwort_hash
    ? await verifyPassword(password, row.passwort_hash)
    : await verifyDummy(password);

  if (!row || !ok) {
    await writeAudit(pool, {
      benutzer: row ? { id: row.id, anzeigename: row.anzeigename } : null,
      modul: 'anmeldung',
      aktion: 'passwort_falsch',
      ergebnis: 'abgelehnt',
      details: row ? null : { konto: 'unbekannt' },
      ip,
    });
    return { ok: false, grund: 'falsch' };
  }
  const benutzer = { id: row.id, anzeigename: row.anzeigename };
  if (row.gesperrt_bis && row.gesperrt_bis.getTime() > Date.now()) {
    await writeAudit(pool, {
      benutzer,
      modul: 'anmeldung',
      aktion: 'gesperrt',
      ergebnis: 'abgelehnt',
      ip,
    });
    return { ok: false, grund: 'gesperrt', bis: row.gesperrt_bis };
  }
  const methoden = await loadMethoden(pool, row.id);
  if (!methoden.passkey && !methoden.totp) {
    // Account without second factor (setup not finished): no login.
    await writeAudit(pool, {
      benutzer,
      modul: 'anmeldung',
      aktion: 'ohne_zweiten_faktor',
      ergebnis: 'abgelehnt',
      ip,
    });
    return { ok: false, grund: 'falsch' };
  }
  if (needsRehash(row.passwort_hash!)) {
    await pool.query('UPDATE benutzer SET passwort_hash = $2 WHERE id = $1', [
      row.id,
      await hashPassword(password),
    ]);
  }
  return { ok: true, benutzer, methoden };
}

export type FaktorErgebnis =
  | { ok: true }
  | { ok: false; gesperrt: false; uebrig: number }
  | { ok: false; gesperrt: true; bis: Date };

async function lockState(pool: Pool, benutzerId: string): Promise<Date | null> {
  const { rows } = await pool.query<{ gesperrt_bis: Date | null }>(
    'SELECT gesperrt_bis FROM benutzer WHERE id = $1',
    [benutzerId],
  );
  const bis = rows[0]?.gesperrt_bis ?? null;
  return bis && bis.getTime() > Date.now() ? bis : null;
}

/** Counts a failed second-factor attempt; locks after the third (spec 5.2). */
export async function recordFailure(
  pool: Pool,
  benutzer: { id: string; anzeigename: string },
  methode: 'totp' | 'passkey',
  ip: string | null,
): Promise<FaktorErgebnis> {
  const { rows } = await pool.query<{ fehlversuche: number; gesperrt_bis: Date | null }>(
    `UPDATE benutzer
        SET fehlversuche = CASE WHEN fehlversuche + 1 >= $2 THEN 0 ELSE fehlversuche + 1 END,
            gesperrt_bis = CASE WHEN fehlversuche + 1 >= $2
                                THEN now() + make_interval(secs => $3) ELSE gesperrt_bis END
      WHERE id = $1
      RETURNING fehlversuche, gesperrt_bis`,
    [benutzer.id, MAX_FEHLVERSUCHE, SPERRE_MS / 1000],
  );
  const row = rows[0]!;
  await writeAudit(pool, {
    benutzer,
    modul: 'anmeldung',
    aktion: 'zweiter_faktor_falsch',
    ergebnis: 'abgelehnt',
    details: { methode },
    ip,
  });
  if (row.gesperrt_bis && row.gesperrt_bis.getTime() > Date.now() && row.fehlversuche === 0) {
    await writeAudit(pool, {
      benutzer,
      modul: 'anmeldung',
      aktion: 'konto_gesperrt',
      ergebnis: 'ok',
      details: { minuten: SPERRE_MS / 60_000 },
      ip,
    });
    return { ok: false, gesperrt: true, bis: row.gesperrt_bis };
  }
  return { ok: false, gesperrt: false, uebrig: MAX_FEHLVERSUCHE - row.fehlversuche };
}

async function recordSuccess(pool: Pool, benutzerId: string): Promise<void> {
  await pool.query(
    'UPDATE benutzer SET fehlversuche = 0, gesperrt_bis = NULL, letzte_anmeldung = now() WHERE id = $1',
    [benutzerId],
  );
}

export async function verifyTotpStep(
  pool: Pool,
  benutzer: { id: string; anzeigename: string },
  code: string,
  key: Buffer,
  ip: string | null,
): Promise<FaktorErgebnis> {
  const bis = await lockState(pool, benutzer.id);
  if (bis) return { ok: false, gesperrt: true, bis };
  const { rows } = await pool.query<{ geheimnis: Buffer; letzter_schritt: string }>(
    'SELECT geheimnis, letzter_schritt FROM totp WHERE benutzer_id = $1',
    [benutzer.id],
  );
  const row = rows[0];
  const step = row
    ? await checkTotp(decryptSecret(row.geheimnis, key), code, Number(row.letzter_schritt))
    : null;
  if (step === null) return recordFailure(pool, benutzer, 'totp', ip);
  // Only accept if no parallel request used the same or a later step.
  const upd = await pool.query(
    'UPDATE totp SET letzter_schritt = $2 WHERE benutzer_id = $1 AND letzter_schritt < $2',
    [benutzer.id, step],
  );
  if (upd.rowCount !== 1) return recordFailure(pool, benutzer, 'totp', ip);
  await recordSuccess(pool, benutzer.id);
  return { ok: true };
}

export async function loadPasskeys(db: Pool | PoolClient, benutzerId: string) {
  const { rows } = await db.query<
    StoredPasskey & { name: string; erstellt_am: Date; zuletzt_benutzt: Date | null }
  >(
    `SELECT id, public_key, zaehler, transports, name, erstellt_am, zuletzt_benutzt
       FROM passkeys WHERE benutzer_id = $1 ORDER BY erstellt_am`,
    [benutzerId],
  );
  return rows;
}

export async function verifyPasskeyStep(
  pool: Pool,
  rp: RelyingParty,
  benutzer: { id: string; anzeigename: string },
  response: AuthenticationResponseJSON,
  challenge: string,
  ip: string | null,
): Promise<FaktorErgebnis> {
  const bis = await lockState(pool, benutzer.id);
  if (bis) return { ok: false, gesperrt: true, bis };
  const passkeys = await loadPasskeys(pool, benutzer.id);
  const passkey = passkeys.find((p) => p.id === response.id);
  const counter = passkey ? await verifyAuthentication(rp, response, challenge, passkey) : null;
  if (counter === null || !passkey) return recordFailure(pool, benutzer, 'passkey', ip);
  await pool.query('UPDATE passkeys SET zaehler = $2, zuletzt_benutzt = now() WHERE id = $1', [
    passkey.id,
    counter,
  ]);
  await recordSuccess(pool, benutzer.id);
  return { ok: true };
}
