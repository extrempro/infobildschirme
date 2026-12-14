import type { PoolClient } from 'pg';
import { writeAudit } from './audit.ts';
import type { Handelnd } from './auth/einladungen.ts';

// Deleting accounts by hand and the nightly clean-up of company accounts without a role.
// Sessions, roles, passkeys, TOTP and invitations go with the account (ON DELETE CASCADE);
// the audit log keeps name and ID (no foreign key, spec 12.1).

export class LoeschFehler extends Error {}

export const AUFRAEUMEN_SCHLUESSEL = 'benutzer.aufraeumen';
export const AUFRAEUMEN_TAGE_MIN = 30;
export const AUFRAEUMEN_TAGE_MAX = 730;

export interface Aufraeumen {
  an: boolean;
  tage: number;
}

export const AUFRAEUMEN_VORGABE: Aufraeumen = { an: false, tage: 90 };

/** Why an account cannot be deleted (null = it can): never oneself, never the last IT account. */
export async function loeschSperre(
  c: PoolClient,
  benutzerId: string,
  selbstId: string | null,
): Promise<string | null> {
  if (benutzerId === selbstId) return 'Dein eigenes Konto kannst du nicht löschen.';
  const { rows } = await c.query<{ it: boolean; andere: number }>(
    `SELECT EXISTS (SELECT 1 FROM rollen_zuweisungen
                     WHERE benutzer_id = $1 AND rolle = 'verwaltung') AS it,
            (SELECT count(DISTINCT z.benutzer_id)::int FROM rollen_zuweisungen z
               JOIN benutzer b ON b.id = z.benutzer_id
              WHERE z.rolle = 'verwaltung' AND b.aktiv AND z.benutzer_id <> $1) AS andere`,
    [benutzerId],
  );
  const r = rows[0]!;
  if (r.it && r.andere === 0) {
    return 'Das ist das letzte Konto mit der Rolle Verwaltung (IT). Gib die Rolle zuerst einem anderen Konto.';
  }
  return null;
}

/** Deletes accounts; returns the names of the deleted ones. Checks every account first. */
export async function benutzerLoeschen(
  c: PoolClient,
  ids: readonly string[],
  von: Handelnd,
  ip: string | null,
): Promise<string[]> {
  if (ids.length === 0) throw new LoeschFehler('Wähle mindestens ein Konto aus.');
  const { rows } = await c.query<{ id: string; anzeigename: string; art: string }>(
    'SELECT id, anzeigename, art FROM benutzer WHERE id = ANY($1::uuid[]) ORDER BY lower(anzeigename)',
    [ids],
  );
  if (rows.length !== new Set(ids).size) throw new LoeschFehler('Ein Konto gibt es nicht mehr.');
  for (const b of rows) {
    const sperre = await loeschSperre(c, b.id, von.id);
    if (sperre) throw new LoeschFehler(rows.length > 1 ? `${b.anzeigename}: ${sperre}` : sperre);
  }
  // The last-IT check per account does not cover deleting all IT accounts at once.
  const it = await c.query<{ n: number }>(
    `SELECT count(DISTINCT z.benutzer_id)::int AS n FROM rollen_zuweisungen z
       JOIN benutzer b ON b.id = z.benutzer_id
      WHERE z.rolle = 'verwaltung' AND b.aktiv AND NOT (z.benutzer_id = ANY($1::uuid[]))`,
    [ids],
  );
  if (it.rows[0]!.n === 0) {
    throw new LoeschFehler(
      'Danach gäbe es kein Konto mit der Rolle Verwaltung (IT) mehr. Nimm eines aus der Auswahl.',
    );
  }
  await c.query('DELETE FROM benutzer WHERE id = ANY($1::uuid[])', [ids]);
  for (const b of rows) {
    await writeAudit(c, {
      benutzer: von,
      modul: 'benutzer',
      aktion: 'geloescht',
      objekt: b.id,
      ergebnis: 'ok',
      details: { name: b.anzeigename, art: b.art },
      ip,
    });
  }
  return rows.map((b) => b.anzeigename);
}

export function aufraeumenLesen(wert: unknown): Aufraeumen {
  const w = (wert ?? {}) as Partial<Aufraeumen>;
  const tage = Number(w.tage);
  return {
    an: w.an === true,
    tage:
      Number.isInteger(tage) && tage >= AUFRAEUMEN_TAGE_MIN && tage <= AUFRAEUMEN_TAGE_MAX
        ? tage
        : AUFRAEUMEN_VORGABE.tage,
  };
}

export async function aufraeumen(c: PoolClient): Promise<Aufraeumen> {
  const r = await c.query<{ wert: unknown }>(
    'SELECT wert FROM einstellungen WHERE schluessel = $1',
    [AUFRAEUMEN_SCHLUESSEL],
  );
  return r.rows[0] ? aufraeumenLesen(r.rows[0].wert) : { ...AUFRAEUMEN_VORGABE };
}

export async function aufraeumenSetzen(
  c: PoolClient,
  neu: Aufraeumen,
  von: Handelnd,
  ip: string | null,
): Promise<void> {
  if (
    !Number.isInteger(neu.tage) ||
    neu.tage < AUFRAEUMEN_TAGE_MIN ||
    neu.tage > AUFRAEUMEN_TAGE_MAX
  ) {
    throw new LoeschFehler(
      `Gib eine Zahl zwischen ${AUFRAEUMEN_TAGE_MIN} und ${AUFRAEUMEN_TAGE_MAX} Tagen ein.`,
    );
  }
  const alt = await aufraeumen(c);
  await c.query(
    `INSERT INTO einstellungen (schluessel, wert, geaendert_am, geaendert_von)
     VALUES ($1, $2, now(), $3)
     ON CONFLICT (schluessel) DO UPDATE
       SET wert = EXCLUDED.wert, geaendert_am = now(), geaendert_von = EXCLUDED.geaendert_von`,
    [AUFRAEUMEN_SCHLUESSEL, JSON.stringify({ an: neu.an, tage: neu.tage }), von.id],
  );
  await writeAudit(c, {
    benutzer: von,
    modul: 'benutzer',
    aktion: 'aufraeumen_geaendert',
    ergebnis: 'ok',
    details: { vorher: alt, nachher: neu },
    ip,
  });
}

/**
 * IDs of the company accounts the clean-up removes: no role and no login for `tage` days
 * (never logged in: counted from creation). Same rule as benutzer_aufraeumen() in SQL.
 */
export async function aufraeumKandidaten(c: PoolClient, tage: number): Promise<string[]> {
  const { rows } = await c.query<{ id: string }>(
    `SELECT b.id FROM benutzer b
      WHERE b.art = 'sso'
        AND coalesce(b.letzte_anmeldung, b.erstellt_am) < now() - make_interval(days => $1)
        AND NOT EXISTS (SELECT 1 FROM rollen_zuweisungen z WHERE z.benutzer_id = b.id)`,
    [tage],
  );
  return rows.map((r) => r.id);
}
