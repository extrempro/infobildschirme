// Entry point of the worker container (runs with Node's type stripping, no build step).
// Phase 1: applies the database migrations and then waits. Background jobs (pg-boss)
// follow in phase 4.
import { databaseUrl } from './lib/server/config.ts';
import { migrate } from './lib/server/db/migrate.ts';

const onlyMigrate = process.argv.includes('--nur-migrieren');

async function main(): Promise<void> {
  const applied = await migrate(databaseUrl('MIGRATION_DATABASE'));
  console.log(
    applied.length > 0 ? `Migrationen angewendet: ${applied.join(', ')}` : 'Datenbank ist aktuell',
  );
  if (onlyMigrate) return;

  console.log('Worker bereit');
  const stop = () => {
    console.log('Worker beendet');
    process.exit(0);
  };
  process.on('SIGTERM', stop);
  process.on('SIGINT', stop);
  // Keep the process alive until jobs are added.
  setInterval(() => undefined, 1 << 30);
}

main().catch((err: unknown) => {
  console.error('Worker konnte nicht starten:', err instanceof Error ? err.message : err);
  process.exit(1);
});
