// Restore (spec 12.2): only on the command line with the app stopped. Checks every file
// against info.json, restores the database in one transaction and unpacks the files of the
// full run and the incremental runs after it into the media store.
import { spawn } from 'node:child_process';
import { createHash } from 'node:crypto';
import { createReadStream } from 'node:fs';
import { readdir, readFile, stat } from 'node:fs/promises';
import { join } from 'node:path';
import { pipeline } from 'node:stream/promises';
import pg, { type Pool } from 'pg';
import { DATEI_DB, DATEI_INFO, DATEI_MEDIEN, pgWerkzeug, verbindung } from './lauf.ts';

export interface Info {
  art: 'infobildschirme-sicherung';
  lauf: number;
  ordner: string;
  umfang: 'voll' | 'inkrementell';
  version: string;
  erstellt_am: string;
  basis: string[];
  dateien: Record<string, { sha256: string; groesse: number }>;
}

export async function infoLesen(pfad: string, ordner: string): Promise<Info> {
  if (!/^[0-9]{8}-[0-9]{6}-[0-9]+$/.test(ordner)) throw new Error(`Ungültiger Lauf: ${ordner}`);
  const info = JSON.parse(await readFile(join(pfad, ordner, DATEI_INFO), 'utf8')) as Info;
  if (info.art !== 'infobildschirme-sicherung' || info.ordner !== ordner) {
    throw new Error(`${ordner}: info.json passt nicht`);
  }
  return info;
}

/** Runs on disk, newest first. */
export async function laeufeAufPlatte(pfad: string): Promise<Info[]> {
  const namen = (await readdir(pfad)).filter((n) => /^[0-9]{8}-[0-9]{6}-[0-9]+$/.test(n));
  const infos = await Promise.all(namen.map((n) => infoLesen(pfad, n).catch(() => null)));
  return infos.filter((i): i is Info => i !== null).sort((a, b) => b.lauf - a.lauf);
}

/** Checks size and SHA-256 of every file of the run against info.json. */
export async function pruefen(pfad: string, info: Info): Promise<void> {
  for (const [name, soll] of Object.entries(info.dateien)) {
    const datei = join(pfad, info.ordner, name);
    const { size } = await stat(datei);
    const h = createHash('sha256');
    await pipeline(createReadStream(datei), async function (q) {
      for await (const s of q) h.update(s as Buffer);
    });
    if (size !== soll.groesse || h.digest('hex') !== soll.sha256) {
      throw new Error(`${info.ordner}/${name}: Prüfsumme stimmt nicht – Datei beschädigt`);
    }
  }
}

function laufen(befehl: string, args: string[], env: NodeJS.ProcessEnv, schluessel?: string) {
  const p = spawn(befehl, args, {
    env: { PATH: process.env.PATH, LANG: 'C.UTF-8', ...env },
    stdio: schluessel === undefined ? ['pipe', 'pipe', 'pipe'] : ['pipe', 'pipe', 'pipe', 'pipe'],
  });
  let fehler = '';
  p.stderr?.on('data', (d: Buffer) => {
    if (fehler.length < 2000) fehler += d.toString();
  });
  if (schluessel !== undefined) (p.stdio[3] as NodeJS.WritableStream).end(schluessel);
  const fertig = new Promise<void>((resolve, reject) => {
    p.on('error', reject);
    p.on('close', (c) =>
      c === 0
        ? resolve()
        : reject(new Error(`${befehl} endete mit ${c}: ${fehler.trim().slice(-300)}`)),
    );
  });
  return { p, fertig };
}

function entschluesseln(datei: string, schluessel: string, gpgHome: string, gpg = 'gpg') {
  return laufen(
    gpg,
    [
      '--homedir',
      gpgHome,
      '--batch',
      '--no-tty',
      '--pinentry-mode',
      'loopback',
      '--passphrase-fd',
      '3',
      '--decrypt',
      datei,
    ],
    {},
    schluessel,
  );
}

/** Connections of the app and the gateway: a restore needs them stopped. */
export async function verbindungenDerApp(pool: Pool): Promise<number> {
  const r = await pool.query<{ n: number }>(
    `SELECT count(*)::int AS n FROM pg_stat_activity
      WHERE datname = current_database() AND pid <> pg_backend_pid()
        AND application_name NOT IN ('infobildschirme-sicherung')
        AND usename IN ('signage_app', 'signage_gw')`,
  );
  return r.rows[0]?.n ?? 0;
}

export interface ZurueckKonfig {
  pfad: string;
  medien: string | null;
  datenbankUrl: string;
  schluessel: string;
  pgRestore?: string;
  gpg?: string;
  tar?: string;
}

/** Restores the run: database, then the files of all runs it builds on. */
export async function wiederherstellen(
  k: ZurueckKonfig,
  ordner: string,
  log: (m: string) => void = console.log,
): Promise<void> {
  const info = await infoLesen(k.pfad, ordner);
  const kette = await Promise.all(info.basis.map((o) => infoLesen(k.pfad, o)));
  for (const i of kette) await pruefen(k.pfad, i);
  const gpgHome = join(k.pfad, '.gnupg');

  log(`Datenbank aus ${ordner} (Version ${info.version}) …`);
  const v = verbindung(k.datenbankUrl);
  const dec = entschluesseln(join(k.pfad, ordner, DATEI_DB), k.schluessel, gpgHome, k.gpg);
  const restore = laufen(
    k.pgRestore ?? pgWerkzeug('pg_restore'),
    ['--clean', '--if-exists', '--single-transaction', '--exit-on-error', '--dbname', v.url],
    v.passwort ? { PGPASSWORD: v.passwort } : {},
  );
  dec.p.stdout!.pipe(restore.p.stdin!);
  await Promise.all([dec.fertig, restore.fertig]);
  // The dump was taken while this run was still going: mark it finished, anything else
  // open as failed – otherwise it would block the next runs.
  const pool = new pg.Pool({ connectionString: k.datenbankUrl, max: 1 });
  try {
    await pool.query(
      `UPDATE sicherungen SET status = CASE WHEN ordner = $1 THEN 'ok' ELSE 'fehler' END,
              beendet_am = coalesce(beendet_am, now()),
              meldung = CASE WHEN ordner = $1 THEN meldung ELSE 'Beim Zurückspielen offen' END
        WHERE status IN ('laeuft', 'angefordert')`,
      [ordner],
    );
    await pool.query(
      `INSERT INTO audit_log (modul, aktion, objekt, ergebnis) VALUES ('sicherung', 'zurueckgespielt', $1, 'ok')`,
      [ordner],
    );
  } finally {
    await pool.end();
  }

  if (k.medien) {
    for (const i of kette) {
      if (!i.dateien[DATEI_MEDIEN]) continue;
      log(`Dateien aus ${i.ordner} (${i.umfang}) …`);
      const d = entschluesseln(join(k.pfad, i.ordner, DATEI_MEDIEN), k.schluessel, gpgHome, k.gpg);
      const t = laufen(
        k.tar ?? 'tar',
        ['--extract', '--keep-newer-files', '-C', k.medien, '-f', '-'],
        {},
      );
      d.p.stdout!.pipe(t.p.stdin!);
      await Promise.all([d.fertig, t.fertig]);
    }
  }
  log(`Zurückgespielt: ${ordner}. Jetzt Server und Gateway wieder starten.`);
}
