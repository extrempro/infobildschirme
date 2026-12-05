// Entry point of the worker container. Applies the database migrations and installs the
// pg-boss schema (as owner), then runs the background jobs with the jobs role (spec 15.3).
import { databaseUrl, readSetting } from './lib/server/config.ts';
import { migrate } from './lib/server/db/migrate.ts';
import { bossEinrichten, dienstStarten } from './lib/server/jobs/dienst.ts';
import { medienPfad } from './lib/server/medien/ablage.ts';
import { signiererAusUmgebung } from './lib/server/manifest/signatur.ts';

const onlyMigrate = process.argv.includes('--nur-migrieren');

async function main(): Promise<void> {
  const ownerUrl = databaseUrl('MIGRATION_DATABASE');
  const applied = await migrate(ownerUrl);
  console.log(
    applied.length > 0 ? `Migrationen angewendet: ${applied.join(', ')}` : 'Datenbank ist aktuell',
  );
  await bossEinrichten(ownerUrl);
  if (onlyMigrate) return;

  if (!readSetting('JOBS_DATABASE_URL')) {
    throw new Error('JOBS_DATABASE_URL fehlt (Anmelde-Rolle des Workers, siehe deploy/README.md)');
  }
  const medienRoot = medienPfad();
  if (!medienRoot) console.warn('MEDIEN_PFAD fehlt – Medien werden nicht umgerechnet');
  const signierer = signiererAusUmgebung();
  if (!signierer) console.warn('Manifest-Signatur nicht eingerichtet – keine Manifeste');

  const dienst = await dienstStarten({
    jobsUrl: databaseUrl('JOBS_DATABASE'),
    medienRoot,
    signierer,
  });
  console.log('Worker bereit');

  let stopping = false;
  const stop = async () => {
    if (stopping) return;
    stopping = true;
    await dienst.stop().catch(() => undefined);
    console.log('Worker beendet');
    process.exit(0);
  };
  process.on('SIGTERM', () => void stop());
  process.on('SIGINT', () => void stop());
}

main().catch((err: unknown) => {
  console.error('Worker konnte nicht starten:', err instanceof Error ? err.message : err);
  process.exit(1);
});
