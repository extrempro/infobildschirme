// One backup run in the worker (spec 12.2): pg_dump (custom format) and an archive of the new
// files (all files in a full run), both encrypted symmetrically with GnuPG (AES-256), plus
// info.json with version and SHA-256 of every file. Copy off-site when configured; old runs
// go by number, never one a restore still needs.
import { spawn } from 'node:child_process';
import { createHash } from 'node:crypto';
import { createReadStream, createWriteStream, existsSync, readdirSync } from 'node:fs';
import { mkdir, rm, stat, writeFile } from 'node:fs/promises';
import { join, relative } from 'node:path';
import { pipeline } from 'node:stream/promises';
import type { Pool } from 'pg';
import { APP_VERSION } from '../version.ts';
import { dateiPfad } from '../medien/ablage.ts';
import {
  einstellungLesen,
  geplantFaellig,
  ordnerName,
  vollNoetig,
  zuLoeschen,
  type LaufInfo,
} from './plan.ts';
import { hochladen, loeschen as s3Loeschen, type S3Ziel } from './s3.ts';

export interface SicherungsKonfig {
  /** Volume „backups“. */
  pfad: string;
  /** Media store (files by SHA-256). */
  medien: string | null;
  /** Owner connection: pg_dump reads everything, past RLS. */
  datenbankUrl: string;
  /** Passphrase (Docker secret backup_key). */
  schluessel: string;
  s3: S3Ziel | null;
  /** Revision of the build (optional, for info.json). */
  revision?: string | null;
  pgDump?: string;
  gpg?: string;
  tar?: string;
}

/** Text for one log line: answers of the object storage must not start new lines (log injection). */
export function einzeilig(t: string): string {
  return t.replace(/[\r\n]+/g, ' ').replace(/\p{Cc}/gu, '');
}

/**
 * Path of a PostgreSQL client tool: PG_DUMP / PG_RESTORE when set, else the newest version
 * under /usr/lib/postgresql (Debian/Ubuntu; the wrapper in the PATH may choose an older one
 * than the server), else the name in the PATH.
 */
export function pgWerkzeug(name: 'pg_dump' | 'pg_restore', env = process.env): string {
  const gesetzt = env[name === 'pg_dump' ? 'PG_DUMP' : 'PG_RESTORE'];
  if (gesetzt) return gesetzt;
  const basis = '/usr/lib/postgresql';
  try {
    const neueste = readdirSync(basis)
      .filter((v) => /^\d+$/.test(v))
      .sort((a, b) => Number(b) - Number(a))
      .map((v) => `${basis}/${v}/bin/${name}`)
      .find((p) => existsSync(p));
    if (neueste) return neueste;
  } catch {
    // no Debian layout
  }
  return name;
}

export const DATEI_DB = 'datenbank.dump.gpg';
export const DATEI_MEDIEN = 'dateien.tar.gpg';
export const DATEI_INFO = 'info.json';

/** Connection string without password (the password goes in PGPASSWORD, not on the command line). */
export function verbindung(url: string): { url: string; passwort: string | null } {
  const u = new URL(url);
  const passwort = u.password ? decodeURIComponent(u.password) : null;
  u.password = '';
  return { url: u.toString(), passwort };
}

function prozess(
  befehl: string,
  args: string[],
  env: NodeJS.ProcessEnv,
  extraFd?: string,
): ReturnType<typeof spawn> & { fertig: Promise<void> } {
  const p = spawn(befehl, args, {
    env: { PATH: process.env.PATH, LANG: 'C.UTF-8', ...env },
    stdio: extraFd === undefined ? ['pipe', 'pipe', 'pipe'] : ['pipe', 'pipe', 'pipe', 'pipe'],
  });
  let fehler = '';
  p.stderr?.on('data', (d: Buffer) => {
    if (fehler.length < 2000) fehler += d.toString();
  });
  if (extraFd !== undefined) {
    const fd = p.stdio[3] as NodeJS.WritableStream;
    fd.end(extraFd);
  }
  const fertig = new Promise<void>((resolve, reject) => {
    p.on('error', reject);
    p.on('close', (code) => {
      if (code === 0) resolve();
      else
        reject(
          new Error(
            `${befehl} endete mit ${code}: ${fehler.trim().split('\n').slice(-2).join(' ').slice(0, 200)}`,
          ),
        );
    });
  });
  return Object.assign(p, { fertig });
}

/** gpg arguments: symmetric, AES-256, passphrase over file descriptor 3. */
export function gpgVerschluesseln(): string[] {
  return [
    '--batch',
    '--yes',
    '--no-tty',
    '--pinentry-mode',
    'loopback',
    '--passphrase-fd',
    '3',
    '--symmetric',
    '--cipher-algo',
    'AES256',
    '--compress-algo',
    'none',
  ];
}

async function sha256Datei(pfad: string): Promise<{ sha256: string; groesse: number }> {
  const h = createHash('sha256');
  await pipeline(createReadStream(pfad), async function (q) {
    for await (const s of q) h.update(s as Buffer);
  });
  return { sha256: h.digest('hex'), groesse: (await stat(pfad)).size };
}

/** Runs `quelle` and encrypts its output into `ziel`. */
async function verschluesselt(
  k: SicherungsKonfig,
  quelle: ReturnType<typeof prozess>,
  ziel: string,
  gpgHome: string,
): Promise<void> {
  const g = prozess(
    k.gpg ?? 'gpg',
    ['--homedir', gpgHome, ...gpgVerschluesseln()],
    {},
    k.schluessel,
  );
  const aus = createWriteStream(ziel, { mode: 0o600 });
  quelle.stdout!.pipe(g.stdin!);
  await Promise.all([quelle.fertig, g.fertig, pipeline(g.stdout!, aus)]);
}

async function laeufeLaden(pool: Pool): Promise<(LaufInfo & { ordner: string | null })[]> {
  const r = await pool.query<LaufInfo & { ordner: string | null }>(
    'SELECT id, nummer, status, umfang, ordner FROM sicherungen ORDER BY nummer',
  );
  return r.rows;
}

/**
 * Carries out the run with this id (status „angefordert“). Returns the final status. Never
 * throws for errors of the backup itself: they go to the run and the protocol.
 */
export async function sicherungAusfuehren(
  pool: Pool,
  k: SicherungsKonfig,
  laufId: string,
  log: (m: string) => void = console.log,
): Promise<'ok' | 'fehler'> {
  const jetzt = new Date();
  const lauf = await pool.query<{ nummer: number }>(
    `UPDATE sicherungen SET status = 'laeuft', gestartet_am = now()
      WHERE id = $1 AND status = 'angefordert' RETURNING nummer`,
    [laufId],
  );
  const nummer = lauf.rows[0]?.nummer;
  if (nummer === undefined) return 'fehler';
  const einstellung = einstellungLesen(
    (
      await pool.query<{ wert: unknown }>(
        "SELECT wert FROM einstellungen WHERE schluessel = 'sicherung'",
      )
    ).rows[0]?.wert,
  );
  const laeufe = await laeufeLaden(pool);
  const voll = vollNoetig(laeufe, einstellung.aufbewahrung);
  const ordner = ordnerName(jetzt, nummer);
  const dir = join(k.pfad, ordner);
  const gpgHome = join(k.pfad, '.gnupg');
  try {
    await mkdir(dir, { recursive: true, mode: 0o700 });
    await mkdir(gpgHome, { recursive: true, mode: 0o700 });
    await pool.query('UPDATE sicherungen SET ordner = $2, umfang = $3 WHERE id = $1', [
      laufId,
      ordner,
      voll ? 'voll' : 'inkrementell',
    ]);

    // Database
    const v = verbindung(k.datenbankUrl);
    const dump = prozess(
      k.pgDump ?? pgWerkzeug('pg_dump'),
      ['--format=custom', '--compress=6', '--dbname', v.url],
      {
        ...(v.passwort ? { PGPASSWORD: v.passwort } : {}),
      },
    );
    await verschluesselt(k, dump, join(dir, DATEI_DB), gpgHome);
    const db = await sha256Datei(join(dir, DATEI_DB));

    // Files: all in a full run, else only those not yet in a run
    const dateien = (
      await pool.query<{ sha256: string; groesse: string }>(
        voll
          ? 'SELECT sha256, groesse::text AS groesse FROM dateien ORDER BY sha256'
          : `SELECT d.sha256, d.groesse::text AS groesse FROM dateien d
              WHERE NOT EXISTS (SELECT 1 FROM sicherung_dateien s WHERE s.sha256 = d.sha256)
              ORDER BY d.sha256`,
      )
    ).rows;
    let medien: { sha256: string; groesse: number } | null = null;
    if (k.medien && dateien.length > 0) {
      const liste = join(dir, 'dateien.liste');
      await writeFile(
        liste,
        dateien.map((d) => relative(k.medien!, dateiPfad(k.medien!, d.sha256))).join('\n') + '\n',
        { mode: 0o600 },
      );
      const tar = prozess(
        k.tar ?? 'tar',
        ['--create', '--ignore-failed-read', '-C', k.medien, '-T', liste, '-f', '-'],
        {},
      );
      await verschluesselt(k, tar, join(dir, DATEI_MEDIEN), gpgHome);
      await rm(liste, { force: true });
      medien = await sha256Datei(join(dir, DATEI_MEDIEN));
    }

    // The runs a restore needs: the last full run and the incremental ones after it
    const basis = voll
      ? [ordner]
      : (() => {
          const ok = laeufe.filter((l) => l.status === 'ok').sort((a, b) => a.nummer - b.nummer);
          const letzteVoll = [...ok].reverse().find((l) => l.umfang === 'voll');
          return [
            ...ok
              .filter((l) => letzteVoll && l.nummer >= letzteVoll.nummer)
              .map((l) => l.ordner!)
              .filter(Boolean),
            ordner,
          ];
        })();
    const info = {
      art: 'infobildschirme-sicherung',
      lauf: nummer,
      ordner,
      umfang: voll ? 'voll' : 'inkrementell',
      version: APP_VERSION,
      revision: k.revision ?? null,
      erstellt_am: jetzt.toISOString(),
      basis,
      dateien: {
        [DATEI_DB]: db,
        ...(medien ? { [DATEI_MEDIEN]: medien } : {}),
      },
      anzahl_dateien: medien ? dateien.length : 0,
    };
    await writeFile(join(dir, DATEI_INFO), JSON.stringify(info, null, 2) + '\n', { mode: 0o600 });

    // Mark the files as backed up (a full run takes them all over).
    if (medien) {
      await pool.query(
        `INSERT INTO sicherung_dateien (sha256, lauf_id)
         SELECT unnest($1::text[]), $2
         ON CONFLICT (sha256) DO UPDATE SET lauf_id = EXCLUDED.lauf_id`,
        [dateien.map((d) => d.sha256), laufId],
      );
    }

    // Copy off-site
    let ausserHaus = false;
    let meldung: string | null = null;
    if (k.s3) {
      try {
        await hochladen(k.s3, `${ordner}/${DATEI_DB}`, join(dir, DATEI_DB), db.sha256);
        if (medien) {
          await hochladen(
            k.s3,
            `${ordner}/${DATEI_MEDIEN}`,
            join(dir, DATEI_MEDIEN),
            medien.sha256,
          );
        }
        const i = await sha256Datei(join(dir, DATEI_INFO));
        await hochladen(k.s3, `${ordner}/${DATEI_INFO}`, join(dir, DATEI_INFO), i.sha256);
        ausserHaus = true;
      } catch (err) {
        meldung =
          `Kopie außer Haus fehlgeschlagen: ${err instanceof Error ? err.message : String(err)}`.slice(
            0,
            300,
          );
        log(`Sicherung ${ordner}: ${einzeilig(meldung)}`);
      }
    }
    await pool.query(
      `UPDATE sicherungen SET status = 'ok', beendet_am = now(), groesse_db = $2,
              dateien_anzahl = $3, groesse_dateien = $4, ausser_haus = $5, meldung = $6
        WHERE id = $1`,
      [laufId, db.groesse, medien ? dateien.length : 0, medien?.groesse ?? 0, ausserHaus, meldung],
    );
    await protokoll(pool, ausserHaus || !k.s3 ? 'ok' : 'fehler', ordner, meldung);
    log(
      `Sicherung ${ordner} fertig (${voll ? 'voll' : 'inkrementell'}, ${dateien.length} Dateien)`,
    );

    await aufraeumen(pool, k, einstellung.aufbewahrung, log);
    return 'ok';
  } catch (err) {
    const meldung = (err instanceof Error ? err.message : String(err)).slice(0, 300);
    log(`Sicherung ${ordner} fehlgeschlagen: ${meldung}`);
    await rm(dir, { recursive: true, force: true }).catch(() => undefined);
    await pool.query(
      `UPDATE sicherungen SET status = 'fehler', beendet_am = now(), meldung = $2 WHERE id = $1`,
      [laufId, meldung],
    );
    await protokoll(pool, 'fehler', ordner, meldung);
    return 'fehler';
  }
}

async function protokoll(
  pool: Pool,
  ergebnis: 'ok' | 'fehler',
  ordner: string,
  meldung: string | null,
): Promise<void> {
  await pool.query(
    `INSERT INTO audit_log (modul, aktion, objekt, ergebnis, details)
     VALUES ('sicherung', 'lauf', $1, $2, $3)`,
    [ordner, ergebnis, meldung ? JSON.stringify({ meldung }) : null],
  );
}

/** Deletes old runs locally and off-site (spec 12.2: number of runs, default 14). */
export async function aufraeumen(
  pool: Pool,
  k: SicherungsKonfig,
  aufbewahrung: number,
  log: (m: string) => void = console.log,
): Promise<number> {
  const laeufe = await laeufeLaden(pool);
  const weg = zuLoeschen(laeufe, aufbewahrung);
  for (const l of weg) {
    const ordner = laeufe.find((x) => x.id === l.id)?.ordner;
    if (ordner) {
      await rm(join(k.pfad, ordner), { recursive: true, force: true });
      if (k.s3 && l.status === 'ok') {
        for (const datei of [DATEI_DB, DATEI_MEDIEN, DATEI_INFO]) {
          await s3Loeschen(k.s3, `${ordner}/${datei}`).catch((err: unknown) =>
            log(
              `Sicherung ${ordner}: außer Haus nicht gelöscht (${einzeilig(err instanceof Error ? err.message : String(err))})`,
            ),
          );
        }
      }
    }
    await pool.query("UPDATE sicherungen SET status = 'geloescht' WHERE id = $1", [l.id]);
    await pool.query('DELETE FROM sicherung_dateien WHERE lauf_id = $1', [l.id]);
  }
  return weg.length;
}

/**
 * Every minute in the worker: a requested run („Jetzt sichern“) or the scheduled one when
 * due. Returns the status of a run carried out, null when none was due.
 */
export async function sicherungPruefen(
  pool: Pool,
  k: SicherungsKonfig,
  jetzt = new Date(),
  log: (m: string) => void = console.log,
): Promise<'ok' | 'fehler' | null> {
  // A run that hangs since a crash: failed.
  await pool.query(
    `UPDATE sicherungen SET status = 'fehler', beendet_am = now(), meldung = 'Abgebrochen (Worker neu gestartet)'
      WHERE status = 'laeuft' AND gestartet_am < now() - interval '6 hours'`,
  );
  const offen = await pool.query<{ id: string }>(
    "SELECT id FROM sicherungen WHERE status = 'angefordert' ORDER BY nummer LIMIT 1",
  );
  let id = offen.rows[0]?.id;
  if (!id) {
    const e = einstellungLesen(
      (
        await pool.query<{ wert: unknown }>(
          "SELECT wert FROM einstellungen WHERE schluessel = 'sicherung'",
        )
      ).rows[0]?.wert,
    );
    const letzter = await pool.query<{ zeit: Date | null }>(
      "SELECT max(erstellt_am) AS zeit FROM sicherungen WHERE art = 'geplant'",
    );
    if (!geplantFaellig(jetzt, e.uhrzeit, letzter.rows[0]?.zeit ?? null)) return null;
    const neu = await pool
      .query<{ id: string }>("INSERT INTO sicherungen (art) VALUES ('geplant') RETURNING id")
      .catch(() => null); // another run is open
    id = neu?.rows[0]?.id;
    if (!id) return null;
  }
  return sicherungAusfuehren(pool, k, id, log);
}
