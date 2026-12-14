// Background jobs (spec 15.3). The handlers work with the jobs role (no RLS area context,
// see migration 0004) and are called by pg-boss in the worker container.
import type { Pool } from 'pg';
import { entfernen, resteEntfernen } from '../medien/ablage.ts';
import {
  bildUmrechnen,
  logoUmrechnen,
  MedienFehler,
  videoUmrechnen,
  type Ergebnis,
} from '../medien/umrechnen.ts';
import { darstellungLaden } from '../darstellung.ts';
import { manifesteBauen, type BauErgebnis } from '../manifest/bauen.ts';
import type { Signierer } from '../manifest/signatur.ts';

export type Log = (msg: string) => void;

const FEHLER_ALLGEMEIN = 'Umrechnen fehlgeschlagen. Lade die Datei noch einmal hoch.';

/**
 * Converts one medium. Marks it „in_arbeit“, computes the variants and swaps them in one
 * transaction – unless the medium changed meanwhile (new focal point: status back to „neu“),
 * then the result is dropped and the next job does the work.
 */
export async function mediumUmrechnen(
  pool: Pool,
  root: string,
  mediumId: string,
  log: Log,
): Promise<'fertig' | 'fehler' | 'uebersprungen'> {
  const start = await pool.query<{
    art: 'bild' | 'video';
    original: string;
    fokus_x: number;
    fokus_y: number;
    hoch_ausschnitt: boolean;
  }>(
    `UPDATE medien SET status = 'in_arbeit', geaendert_am = now()
      WHERE id = $1 AND status = 'neu'
      RETURNING art, original, fokus_x, fokus_y, hoch_ausschnitt`,
    [mediumId],
  );
  const m = start.rows[0];
  if (!m) return 'uebersprungen';

  let ergebnis: Ergebnis;
  try {
    ergebnis =
      m.art === 'bild'
        ? await bildUmrechnen(root, m.original, { x: m.fokus_x, y: m.fokus_y })
        : await videoUmrechnen(
            root,
            m.original,
            m.hoch_ausschnitt ? { x: m.fokus_x, y: m.fokus_y } : null,
          );
  } catch (err) {
    const meldung = err instanceof MedienFehler ? err.message : FEHLER_ALLGEMEIN;
    if (!(err instanceof MedienFehler)) {
      log(`Medium ${mediumId}: ${err instanceof Error ? err.message : String(err)}`);
    }
    await pool.query(
      `UPDATE medien SET status = 'fehler', fehler = $2, geaendert_am = now()
        WHERE id = $1 AND status = 'in_arbeit'`,
      [mediumId, meldung],
    );
    return 'fehler';
  }

  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    for (const v of ergebnis.varianten) {
      await client.query(
        `INSERT INTO dateien (sha256, mime, groesse, breite, hoehe, dauer_ms)
         VALUES ($1, $2, $3, $4, $5, $6) ON CONFLICT (sha256) DO NOTHING`,
        [v.sha256, v.mime, v.groesse, v.breite, v.hoehe, v.dauer_ms],
      );
    }
    // size and length of the original for the detail page
    await client.query(
      `UPDATE dateien SET breite = $2, hoehe = $3, dauer_ms = $4
        WHERE sha256 = $1 AND breite IS NULL`,
      [m.original, ergebnis.original.breite, ergebnis.original.hoehe, ergebnis.original.dauer_ms],
    );
    const fertig = await client.query(
      `UPDATE medien SET status = 'fertig', fehler = NULL, geaendert_am = now()
        WHERE id = $1 AND status = 'in_arbeit'`,
      [mediumId],
    );
    if (fertig.rowCount === 0) {
      await client.query('ROLLBACK');
      return 'uebersprungen';
    }
    await client.query('DELETE FROM medien_varianten WHERE medium_id = $1', [mediumId]);
    for (const v of ergebnis.varianten) {
      await client.query(
        'INSERT INTO medien_varianten (medium_id, art, sha256) VALUES ($1, $2, $3)',
        [mediumId, v.art, v.sha256],
      );
    }
    await client.query('COMMIT');
    return 'fertig';
  } catch (err) {
    await client.query('ROLLBACK').catch(() => undefined);
    throw err;
  } finally {
    client.release();
  }
}

/** Media left in „in_arbeit“ by a stopped worker start again (single worker assumed). */
export async function liegengebliebeneMedien(pool: Pool): Promise<{ id: string; art: string }[]> {
  await pool.query("UPDATE medien SET status = 'neu' WHERE status = 'in_arbeit'");
  const r = await pool.query<{ id: string; art: string }>(
    "SELECT id, art FROM medien WHERE status = 'neu' ORDER BY erstellt_am",
  );
  return r.rows;
}

export async function mediumArt(pool: Pool, id: string): Promise<'bild' | 'video' | null> {
  const r = await pool.query<{ art: 'bild' | 'video' }>(
    "SELECT art FROM medien WHERE id = $1 AND status = 'neu'",
    [id],
  );
  return r.rows[0]?.art ?? null;
}

/**
 * Converts a newly uploaded logo (Verwaltung › Darstellung) into the image for the screens.
 * Runs before the manifests are built; the result changes the look, which queues another
 * build. Returns whether there was a logo waiting.
 */
export async function logoPruefen(pool: Pool, root: string, log: Log): Promise<boolean> {
  const logo = (await darstellungLaden(pool)).logo;
  if (!logo || logo.datei || logo.fehler) return false;
  let datei: string | null = null;
  let fehler: string | null = null;
  try {
    const png = await logoUmrechnen(root, logo.original, logo.mime);
    await pool.query(
      `INSERT INTO dateien (sha256, mime, groesse, breite, hoehe)
       VALUES ($1, 'image/webp', $2, $3, $4) ON CONFLICT (sha256) DO NOTHING`,
      [png.sha256, png.groesse, png.breite, png.hoehe],
    );
    datei = png.sha256;
  } catch (err) {
    if (!(err instanceof MedienFehler)) {
      log(`Logo: ${err instanceof Error ? err.message : String(err)}`);
    }
    fehler = err instanceof MedienFehler ? err.message : FEHLER_ALLGEMEIN;
  }
  await pool.query('SELECT darstellung_logo_fertig($1, $2, $3)', [logo.original, datei, fehler]);
  return true;
}

export async function manifesteAktualisieren(
  pool: Pool,
  signierer: Signierer | null,
  log: Log,
): Promise<BauErgebnis | null> {
  if (!signierer) {
    log('Manifest-Signatur nicht eingerichtet – Manifeste werden nicht gebaut');
    return null;
  }
  const ergebnis = await manifesteBauen(pool, signierer);
  if (ergebnis.neu > 0) log(`Manifeste: ${ergebnis.neu} von ${ergebnis.bildschirme} neu`);
  return ergebnis;
}

/** Spec 12.1: deletes log entries older than the configured retention. */
export async function protokollBereinigen(pool: Pool): Promise<number> {
  const e = await pool.query<{ wert: unknown }>(
    "SELECT wert FROM einstellungen WHERE schluessel = 'protokoll.aufbewahrung_tage'",
  );
  const tage = Number(e.rows[0]?.wert ?? 90);
  const r = await pool.query<{ n: string }>('SELECT audit_log_bereinigen($1) AS n', [tage]);
  return Number(r.rows[0]?.n ?? 0);
}

/** Readings of the diagnosis curves: technical data, 14 days (spec 12.1). */
export const MESSWERTE_TAGE = 14;

export async function messwerteBereinigen(pool: Pool, tage = MESSWERTE_TAGE): Promise<number> {
  const r = await pool.query<{ n: string }>('SELECT messwerte_bereinigen($1) AS n', [tage]);
  return Number(r.rows[0]?.n ?? 0);
}

/** Screenshots after 30 days, player logs after 14 days (spec 16). */
export async function diagnoseBereinigen(
  pool: Pool,
  screenshotTage = 30,
  logTage = 14,
): Promise<number> {
  const r = await pool.query<{ n: string }>('SELECT diagnose_bereinigen($1, $2) AS n', [
    screenshotTage,
    logTage,
  ]);
  return Number(r.rows[0]?.n ?? 0);
}

export async function kopplungenAufraeumen(pool: Pool): Promise<number> {
  const r = await pool.query<{ n: string }>('SELECT kopplungen_aufraeumen() AS n');
  return Number(r.rows[0]?.n ?? 0);
}

/** Days a single focus slide stays after its production has no more dates (0.56.0). */
export const FOKUS_FRIST_TAGE = 14;

/**
 * Single focus slides whose production has no upcoming dates (or left the API) are marked,
 * and removed after FOKUS_FRIST_TAGE; the gap in the playlist closes, the log gets an entry.
 */
export async function fokusAufraeumen(pool: Pool, tage = FOKUS_FRIST_TAGE): Promise<number> {
  const r = await pool.query<{ n: number }>('SELECT fokus_aufraeumen($1) AS n', [tage]);
  return Number(r.rows[0]?.n ?? 0);
}

/** Company accounts without a role after the set days, when switched on (benutzer_aufraeumen). */
export async function benutzerAufraeumen(pool: Pool): Promise<number> {
  const r = await pool.query<{ n: number }>('SELECT benutzer_aufraeumen() AS n');
  return Number(r.rows[0]?.n ?? 0);
}

/** Expired sessions (idle limit from spec 5.3) and login steps. */
export async function anmeldungAufraeumen(pool: Pool, leerlaufMin = 30): Promise<number> {
  const r = await pool.query<{ n: string }>('SELECT anmeldung_aufraeumen($1) AS n', [leerlaufMin]);
  return Number(r.rows[0]?.n ?? 0);
}

/**
 * Removes files no medium and no variant uses any more (after a day, so a running upload or
 * a player still on the previous manifest is not affected), plus leftovers of aborted work.
 */
export async function dateienAufraeumen(pool: Pool, root: string): Promise<number> {
  const r = await pool.query<{ sha256: string }>(
    `DELETE FROM dateien d
      WHERE d.erstellt_am < now() - interval '1 day'
        AND NOT EXISTS (SELECT 1 FROM medien m WHERE m.original = d.sha256)
        AND NOT EXISTS (SELECT 1 FROM medien_varianten v WHERE v.sha256 = d.sha256)
        AND NOT EXISTS (SELECT 1 FROM spielplan_bilder b WHERE b.quer = d.sha256 OR b.hoch = d.sha256)
        AND NOT EXISTS (SELECT 1 FROM einstellungen e
                         WHERE e.schluessel = 'darstellung'
                           AND d.sha256 IN (e.wert -> 'schriften' ->> 'titel', e.wert -> 'schriften' ->> 'text',
                                            e.wert -> 'logo' ->> 'datei'))
      RETURNING sha256`,
  );
  for (const { sha256 } of r.rows) {
    await entfernen(root, sha256);
  }
  await resteEntfernen(root, 24 * 60 * 60 * 1000);
  return r.rows.length;
}
