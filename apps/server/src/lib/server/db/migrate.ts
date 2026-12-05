import { fileURLToPath } from 'node:url';
import { runner } from 'node-pg-migrate';

// In the container image the services are bundled; MIGRATIONS_PFAD points to the folder.
export const MIGRATIONS_DIR =
  process.env.MIGRATIONS_PFAD ?? fileURLToPath(new URL('../../../../migrations', import.meta.url));

/**
 * Applies all pending migrations as the owner role. An advisory lock prevents parallel runs
 * (server and worker may start at the same time); all pending files run in one transaction.
 */
export async function migrate(
  connectionString: string,
  log: (msg: string) => void = () => undefined,
): Promise<string[]> {
  const applied = await runner({
    databaseUrl: connectionString,
    dir: MIGRATIONS_DIR,
    direction: 'up',
    migrationsTable: 'pgmigrations',
    count: Infinity,
    singleTransaction: true,
    checkOrder: true,
    advisoryLockMode: 'wait',
    log,
  });
  return applied.map((m) => m.name);
}
