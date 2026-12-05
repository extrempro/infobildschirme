import pg from 'pg';
import { databaseUrl } from '../config.ts';

let pool: pg.Pool | undefined;

/** Shared connection pool of the app role (subject to Row Level Security). */
export function getPool(): pg.Pool {
  if (pool) return pool;
  pool = new pg.Pool({
    connectionString: databaseUrl('DATABASE'),
    max: 10,
    idleTimeoutMillis: 30_000,
    connectionTimeoutMillis: 5_000,
    application_name: 'infobildschirme-server',
  });
  // Errors on idle connections (e.g. database restarted) must not end the process;
  // the pool replaces the connection.
  pool.on('error', (err) => {
    console.error('Datenbankverbindung im Leerlauf fehlerhaft:', err.message);
  });
  return pool;
}

export async function closePool(): Promise<void> {
  await pool?.end();
  pool = undefined;
}
