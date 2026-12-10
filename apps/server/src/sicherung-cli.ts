// Backup on the command line (spec 12.2). Runs in the worker container:
//   sicherung-cli liste                          runs on disk
//   sicherung-cli jetzt                          one run now
//   sicherung-cli pruefen <lauf>                 checksums of a run and the runs it needs
//   sicherung-cli wiederherstellen <lauf> [--trotzdem]
//                                                only with server and gateway stopped
import pg from 'pg';
import { databaseUrl, readSetting, requireSetting } from './lib/server/config.ts';
import { medienPfad } from './lib/server/medien/ablage.ts';
import { sicherungAusfuehren } from './lib/server/sicherung/lauf.ts';
import {
  infoLesen,
  laeufeAufPlatte,
  pruefen,
  verbindungenDerApp,
  wiederherstellen,
} from './lib/server/sicherung/zurueck.ts';

const AUFRUF = `Aufruf:
  sicherung-cli liste
  sicherung-cli jetzt
  sicherung-cli pruefen <lauf>
  sicherung-cli wiederherstellen <lauf> [--trotzdem]`;

async function main(): Promise<void> {
  const [befehl, lauf] = process.argv.slice(2);
  const pfad = requireSetting('SICHERUNG_PFAD');
  if (befehl === 'liste') {
    for (const i of await laeufeAufPlatte(pfad)) {
      console.log(`${i.ordner}  ${i.umfang.padEnd(12)}  Version ${i.version}  ${i.erstellt_am}`);
    }
    return;
  }
  if (befehl === 'pruefen' && lauf) {
    const info = await infoLesen(pfad, lauf);
    for (const o of info.basis) await pruefen(pfad, await infoLesen(pfad, o));
    console.log(`In Ordnung: ${info.basis.join(', ')}`);
    return;
  }
  const ownerUrl = databaseUrl('MIGRATION_DATABASE');
  const pool = new pg.Pool({
    connectionString: ownerUrl,
    max: 2,
    application_name: 'infobildschirme-sicherung',
  });
  try {
    if (befehl === 'jetzt') {
      const r = await pool.query<{ id: string }>(
        "INSERT INTO sicherungen (art) VALUES ('kommando') RETURNING id",
      );
      const s = await sicherungAusfuehren(
        pool,
        {
          pfad,
          medien: medienPfad(),
          datenbankUrl: ownerUrl,
          schluessel: requireSetting('BACKUP_KEY'),
          s3: null,
          revision: readSetting('REVISION') ?? null,
        },
        r.rows[0]!.id,
      );
      process.exitCode = s === 'ok' ? 0 : 1;
      return;
    }
    if (befehl === 'wiederherstellen' && lauf) {
      const n = await verbindungenDerApp(pool);
      if (n > 0 && !process.argv.includes('--trotzdem')) {
        throw new Error(
          `Server oder Gateway sind noch mit der Datenbank verbunden (${n}). Erst anhalten: docker compose stop server gateway`,
        );
      }
      await pool.end();
      await wiederherstellen(
        {
          pfad,
          medien: medienPfad(),
          datenbankUrl: ownerUrl,
          schluessel: requireSetting('BACKUP_KEY'),
        },
        lauf,
      );
      return;
    }
    console.error(AUFRUF);
    process.exitCode = 2;
  } finally {
    await pool.end().catch(() => undefined);
  }
}

main().catch((err: unknown) => {
  console.error(err instanceof Error ? err.message : err);
  process.exit(1);
});
