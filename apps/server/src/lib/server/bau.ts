// Build from the admin UI (spec 6.6): the IT starts a build of the agent package, the update
// package and/or the installation stick; the build service (own container with mkosi, runs privileged
// next to the app) fetches the job with BAU_TOKEN, reports log lines and the result. Its output
// lands in the shared folder BAU_AUSGABE: the update package goes into the usual check (job
// update.pruefen), the stick stays there for download for 24 hours.
import { createReadStream } from 'node:fs';
import { stat, unlink } from 'node:fs/promises';
import { basename, join } from 'node:path';
import type { Pool, PoolClient } from 'pg';
import { readSetting } from './config.ts';
import { writeAudit } from './audit.ts';
import { empfangen } from './medien/ablage.ts';
import type { Handelnd } from './auth/einladungen.ts';

/** How long a built stick stays for download (it carries the VPN and WLAN keys). */
export const INSTALLER_STUNDEN = 24;
/** Finished jobs kept with their log; older ones are deleted by bau.aufraeumen. */
export const AUFTRAEGE_BEHALTEN = 20;
/** Downloading the stick (VPN and WLAN keys inside) needs a login from the last 15 minutes. */
export const FRISCH_MS = 15 * 60_000;
/** A build running longer than this is considered stuck. */
export const BAU_HOECHSTENS_STUNDEN = 3;
/** At most this much log is kept (older lines drop out at the front). */
export const LOG_ZEICHEN = 200_000;

export interface BauEinstellungen {
  token: string | undefined;
  ausgabe: string | undefined;
}

export function bauEinstellungen(env: NodeJS.ProcessEnv = process.env): BauEinstellungen {
  return { token: readSetting('BAU_TOKEN', env), ausgabe: readSetting('BAU_AUSGABE', env) };
}

export type BauStatus = 'wartet' | 'laeuft' | 'fertig' | 'fehler';

export interface BauAuftrag {
  id: string;
  version: string;
  mit_update: boolean;
  mit_installer: boolean;
  mit_agent: boolean;
  status: BauStatus;
  meldung: string | null;
  log: string;
  erstellt_von_name: string;
  erstellt_am: Date;
  gestartet_am: Date | null;
  beendet_am: Date | null;
  update_pruefung: string | null;
  installer_datei: string | null;
  installer_groesse: string | null;
  installer_bis: Date | null;
}

/** File names the build service may report (exactly the version of the job). */
export function erwarteteDatei(art: 'update' | 'agent' | 'installer', version: string): string {
  return art === 'installer'
    ? `infobildschirme-installer_${version}.raw`
    : `infobildschirme-${art}_${version}.tar`;
}

/** Fehler mit Meldung für die Verwaltung. */
export class BauFehler extends Error {}

export async function auftragAnlegen(
  c: PoolClient,
  e: { version: string; update: boolean; installer: boolean; agent?: boolean },
  von: Handelnd,
  ip: string | null,
): Promise<string> {
  if (!e.update && !e.installer && !e.agent)
    throw new BauFehler('Wähle mindestens eines: Agent-Paket, Update-Paket oder Stick.');
  try {
    const { rows } = await c.query<{ id: string }>(
      `INSERT INTO bau_auftraege (version, mit_update, mit_installer, mit_agent, erstellt_von, erstellt_von_name)
       VALUES ($1, $2, $3, $4, $5, $6) RETURNING id`,
      [e.version, e.update, e.installer, e.agent ?? false, von.id, von.anzeigename],
    );
    await writeAudit(c, {
      benutzer: von,
      modul: 'updates',
      aktion: 'bau_gestartet',
      objekt: e.version,
      ergebnis: 'ok',
      details: { update: e.update, installer: e.installer, agent: e.agent ?? false },
      ip,
    });
    return rows[0]!.id;
  } catch (err) {
    if ((err as { code?: string }).code === '23505') {
      throw new BauFehler('Es läuft schon ein Bau. Warte, bis er fertig ist.');
    }
    throw err;
  }
}

/** The build service takes the oldest waiting job (null: nothing to do). */
export async function auftragHolen(
  c: PoolClient,
): Promise<Pick<
  BauAuftrag,
  'id' | 'version' | 'mit_update' | 'mit_installer' | 'mit_agent'
> | null> {
  const { rows } = await c.query<
    Pick<BauAuftrag, 'id' | 'version' | 'mit_update' | 'mit_installer' | 'mit_agent'>
  >(
    `UPDATE bau_auftraege SET status = 'laeuft', gestartet_am = now()
      WHERE id = (SELECT id FROM bau_auftraege WHERE status = 'wartet'
                   ORDER BY erstellt_am LIMIT 1 FOR UPDATE SKIP LOCKED)
      RETURNING id, version, mit_update, mit_installer, mit_agent`,
  );
  return rows[0] ?? null;
}

/** Appends log lines of a running job; false if it does not run (any more). */
export async function logAnhaengen(c: PoolClient, id: string, zeilen: string[]): Promise<boolean> {
  const text = zeilen.map((z) => `${z.replace(/[\r\n]+/g, ' ')}\n`).join('');
  const { rowCount } = await c.query(
    `UPDATE bau_auftraege SET log = right(log || $2, $3) WHERE id = $1 AND status = 'laeuft'`,
    [id, text, LOG_ZEICHEN],
  );
  return (rowCount ?? 0) > 0;
}

/**
 * The IT cancels a waiting or running job (0.122.0). The build service notices it at its next
 * report (every 5 s) and stops the build; until then nothing is taken over from it.
 */
export async function auftragAbbrechen(
  c: PoolClient,
  id: string,
  von: Handelnd,
  ip: string | null,
): Promise<boolean> {
  const { rows } = await c.query<{ version: string; status: BauStatus }>(
    `UPDATE bau_auftraege b SET status = 'fehler', beendet_am = now(),
            meldung = left('Abgebrochen von ' || $2, 300)
       FROM (SELECT status FROM bau_auftraege WHERE id = $1) alt
      WHERE b.id = $1 AND b.status IN ('wartet', 'laeuft')
      RETURNING b.version, alt.status`,
    [id, von.anzeigename],
  );
  const a = rows[0];
  if (!a) return false;
  await writeAudit(c, {
    benutzer: von,
    modul: 'updates',
    aktion: 'bau_abgebrochen',
    objekt: a.version,
    ergebnis: 'ok',
    details: { vorher: a.status },
    ip,
  });
  return true;
}

/** Whether a job still runs – the build service asks between its reports (0.122.0). */
export async function auftragLaeuft(c: PoolClient, id: string): Promise<boolean> {
  const { rowCount } = await c.query(
    `SELECT 1 FROM bau_auftraege WHERE id = $1 AND status = 'laeuft'`,
    [id],
  );
  return (rowCount ?? 0) > 0;
}

/**
 * The build service has just started: a job still marked as running was interrupted (container
 * restarted, e.g. by an update) and can never finish (0.122.0).
 */
export async function auftraegeVerwaist(c: PoolClient): Promise<number> {
  const { rowCount } = await c.query(
    `UPDATE bau_auftraege SET status = 'fehler', beendet_am = now(),
            meldung = 'Abgebrochen: Bau-Dienst wurde während des Baus neu gestartet'
      WHERE status = 'laeuft'`,
  );
  return rowCount ?? 0;
}

/**
 * Ends a running job. On success the update package is taken into the media inbox and
 * checked like an upload; the stick stays in the build folder for 24 hours.
 */
export async function auftragBeenden(
  c: PoolClient,
  id: string,
  e: { ok: boolean; meldung?: string },
  o: { ausgabe: string; medien: string | null; updateMaxBytes: number },
): Promise<boolean> {
  const { rows } = await c.query<BauAuftrag & { erstellt_von: string | null }>(
    `SELECT * FROM bau_auftraege WHERE id = $1 AND status = 'laeuft' FOR UPDATE`,
    [id],
  );
  const a = rows[0];
  if (!a) return false;
  const von = { id: a.erstellt_von, anzeigename: a.erstellt_von_name };
  const fehler = async (meldung: string) => {
    await c.query(
      `UPDATE bau_auftraege SET status = 'fehler', meldung = $2, beendet_am = now() WHERE id = $1`,
      [id, meldung.slice(0, 300)],
    );
    await writeAudit(c, {
      benutzer: von,
      modul: 'updates',
      aktion: 'bau_beendet',
      objekt: a.version,
      ergebnis: 'fehler',
      details: { meldung: meldung.slice(0, 300) },
    });
    return true;
  };
  if (!e.ok) return fehler(e.meldung?.trim() || 'Der Bau ist fehlgeschlagen – siehe Protokoll.');

  let pruefung: string | null = null;
  for (const art of ['update', 'agent'] as const) {
    if (!(art === 'update' ? a.mit_update : a.mit_agent)) continue;
    if (!o.medien) return fehler('Die Medienablage ist nicht eingerichtet.');
    const name = erwarteteDatei(art, a.version);
    const quelle = join(o.ausgabe, name);
    let eingang;
    try {
      eingang = await empfangen(
        o.medien,
        createReadStream(quelle) as unknown as AsyncIterable<Uint8Array>,
        () => o.updateMaxBytes,
      );
    } catch {
      return fehler(
        `${art === 'agent' ? 'Agent-Paket' : 'Update-Paket'} ${name} fehlt oder ist zu groß.`,
      );
    }
    const { rows: neu } = await c.query<{ id: string }>(
      `INSERT INTO update_pruefungen (datei, dateiname, groesse, sha256, erstellt_von, erstellt_von_name)
       VALUES ($1, $2, $3, $4, $5, $6) RETURNING id`,
      [basename(eingang.pfad), name, eingang.groesse, eingang.sha256, von.id, von.anzeigename],
    );
    if (art === 'update') pruefung = neu[0]!.id;
    await unlink(quelle).catch(() => undefined);
  }
  let installer: { datei: string; groesse: number } | null = null;
  if (a.mit_installer) {
    const datei = erwarteteDatei('installer', a.version);
    try {
      installer = { datei, groesse: (await stat(join(o.ausgabe, datei))).size };
    } catch {
      return fehler(`Installations-Stick ${datei} fehlt.`);
    }
  }
  await c.query(
    `UPDATE bau_auftraege SET status = 'fertig', beendet_am = now(), update_pruefung = $2,
            installer_datei = $3, installer_groesse = $4,
            installer_bis = CASE WHEN $3::text IS NULL THEN NULL
                                 ELSE now() + make_interval(hours => $5) END
      WHERE id = $1`,
    [id, pruefung, installer?.datei ?? null, installer?.groesse ?? null, INSTALLER_STUNDEN],
  );
  await writeAudit(c, {
    benutzer: von,
    modul: 'updates',
    aktion: 'bau_beendet',
    objekt: a.version,
    ergebnis: 'ok',
    details: { update: a.mit_update, installer: a.mit_installer, agent: a.mit_agent },
  });
  return true;
}

/** Latest jobs for the admin page, newest first. */
export async function bauListe(c: PoolClient, anzahl = 5): Promise<BauAuftrag[]> {
  const { rows } = await c.query<BauAuftrag>(
    `SELECT id, version, mit_update, mit_installer, mit_agent, status, meldung, log, erstellt_von_name,
            erstellt_am, gestartet_am, beendet_am, update_pruefung, installer_datei,
            installer_groesse::text, installer_bis
       FROM bau_auftraege ORDER BY erstellt_am DESC LIMIT $1`,
    [anzahl],
  );
  return rows;
}

/** The last lines of a log for the page (the full log stays in the database). */
export function letzteZeilen(log: string, anzahl = 40): string[] {
  const z = log.split('\n').filter((x) => x.length > 0);
  return z.slice(-anzahl);
}

/**
 * Worker job bau.aufraeumen (hourly): deletes sticks after 24 hours, ends jobs that ran
 * too long (build service stopped or lost) and keeps only the latest finished jobs.
 */
export async function bauAufraeumen(pool: Pool, ausgabe: string | undefined): Promise<number> {
  await pool.query(
    `UPDATE bau_auftraege SET status = 'fehler', beendet_am = now(),
            meldung = 'Abgebrochen: keine Rückmeldung vom Bau-Dienst'
      WHERE (status = 'laeuft' AND gestartet_am < now() - make_interval(hours => $1))
         OR (status = 'wartet' AND erstellt_am < now() - make_interval(hours => $1))`,
    [BAU_HOECHSTENS_STUNDEN],
  );
  const { rows } = await pool.query<{ id: string; installer_datei: string }>(
    `SELECT id, installer_datei FROM bau_auftraege
      WHERE installer_datei IS NOT NULL AND installer_bis < now()`,
  );
  for (const r of rows) {
    if (ausgabe) await unlink(join(ausgabe, r.installer_datei)).catch(() => undefined);
    await pool.query(
      'UPDATE bau_auftraege SET installer_datei = NULL, installer_bis = NULL WHERE id = $1',
      [r.id],
    );
  }
  // Who built what stays in the audit log; the job rows with their logs are trimmed.
  await pool.query(
    `DELETE FROM bau_auftraege
      WHERE status IN ('fertig', 'fehler') AND installer_datei IS NULL
        AND id NOT IN (SELECT id FROM bau_auftraege ORDER BY erstellt_am DESC LIMIT $1)`,
    [AUFTRAEGE_BEHALTEN],
  );
  return rows.length;
}

/** The stick of a job for download (null: none, expired or file gone). */
export async function installerFuerDownload(
  c: PoolClient,
  id: string,
  ausgabe: string,
): Promise<{ pfad: string; datei: string; groesse: number; version: string } | null> {
  const { rows } = await c.query<{ installer_datei: string; version: string }>(
    `SELECT installer_datei, version FROM bau_auftraege
      WHERE id = $1 AND installer_datei IS NOT NULL AND installer_bis > now()`,
    [id],
  );
  const r = rows[0];
  if (!r) return null;
  const pfad = join(ausgabe, r.installer_datei);
  try {
    return { pfad, datei: r.installer_datei, groesse: (await stat(pfad)).size, version: r.version };
  } catch {
    return null;
  }
}
