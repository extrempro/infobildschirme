// Migration 0039: an already converted logo is converted once more (the worker then cuts off
// transparent margins); the original stays.
import { readdirSync } from 'node:fs';
import { runner } from 'node-pg-migrate';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { MIGRATIONS_DIR } from '../../src/lib/server/db/migrate.ts';
import { createTestDb, type TestDb } from './setup.ts';

let db: TestDb;
let url: string;
const sha = (c: string) => c.repeat(64);
/** 0039 and every migration after it. */
const spaeter = readdirSync(MIGRATIONS_DIR).filter((f) => f.endsWith('.sql') && f >= '0039').length;

beforeAll(async () => {
  db = await createTestDb();
  const r = await db.owner.query<{ db: string }>('SELECT current_database() AS db');
  const u = new URL(process.env.TEST_DATABASE_ADMIN_URL!);
  u.pathname = `/${r.rows[0]!.db}`;
  url = u.toString();
});

afterAll(async () => {
  await db?.drop();
});

const schritt = (direction: 'up' | 'down') =>
  runner({
    databaseUrl: url,
    dir: MIGRATIONS_DIR,
    direction,
    migrationsTable: 'pgmigrations',
    count: spaeter,
    log: () => undefined,
  });

describe('Migration 0039', () => {
  it('rechnet ein fertiges Logo neu um', async () => {
    await schritt('down');
    await db.owner.query(
      `INSERT INTO einstellungen (schluessel, wert) VALUES ('darstellung', $1::jsonb)
       ON CONFLICT (schluessel) DO UPDATE SET wert = EXCLUDED.wert`,
      [
        JSON.stringify({
          logo: { original: sha('a'), mime: 'image/png', datei: sha('b'), fehler: null },
        }),
      ],
    );
    await schritt('up');
    const r = await db.owner.query<{ logo: { original: string; datei: string | null } }>(
      "SELECT wert -> 'logo' AS logo FROM einstellungen WHERE schluessel = 'darstellung'",
    );
    expect(r.rows[0]!.logo).toMatchObject({ original: sha('a'), datei: null });
  });
});
