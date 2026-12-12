// Migration 0035: slides of the former template „Heute im Spielplan“ become pages with the
// block „Heute“ in the same place of their playlist; the down migration runs too.
import { readdirSync } from 'node:fs';
import { runner } from 'node-pg-migrate';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { MIGRATIONS_DIR, migrate } from '../../src/lib/server/db/migrate.ts';
import { createTestDb, type TestDb } from './setup.ts';

let db: TestDb;
/** 0035 and every migration after it: rolled back together, then applied again. */
const spaeter = readdirSync(MIGRATIONS_DIR)
  .filter((f) => f.endsWith('.sql') && f >= '0035')
  .map((f) => f.replace(/\.sql$/, ''))
  .sort();
let url: string;

beforeAll(async () => {
  db = await createTestDb();
  // Down to before 0035 (0036 is newer), then up again.
  const r = await db.owner.query<{ db: string }>('SELECT current_database() AS db');
  const u = new URL(process.env.TEST_DATABASE_ADMIN_URL!);
  u.pathname = `/${r.rows[0]!.db}`;
  url = u.toString();
});

afterAll(async () => {
  await db?.drop();
});

describe('Migration 0035', () => {
  it('macht aus Heute-Folien Seiten und lässt sich zurücknehmen', async () => {
    await runner({
      databaseUrl: url,
      dir: MIGRATIONS_DIR,
      direction: 'down',
      migrationsTable: 'pgmigrations',
      count: spaeter.length,
      log: () => undefined,
    });
    const bereich = (
      await db.owner.query<{ id: string }>("SELECT id FROM bereiche WHERE kuerzel = 'oeffentlich'")
    ).rows[0]!.id;
    const p = await db.owner.query<{ id: string }>(
      `INSERT INTO playlists (bereich_id, name, ausrichtung) VALUES ($1, 'Liste', 'beides') RETURNING id`,
      [bereich],
    );
    const f = await db.owner.query<{ id: string }>(
      `INSERT INTO folien (bereich_id, art, vorlage, einstellungen, dauer_ms)
       VALUES ($1, 'vorlage', 'heute', '{"spielstaette": "Spielstätte A", "leer": "ueberspringen"}', 15000),
              ($1, 'vorlage', 'monat', '{"leer": "hinweis"}', 12000)
       RETURNING id`,
      [bereich],
    );
    await db.owner.query(
      `INSERT INTO playlist_folien (playlist_id, folie_id, bereich_id, position)
       VALUES ($1, $2, $4, 0), ($1, $3, $4, 1)`,
      [p.rows[0]!.id, f.rows[0]!.id, f.rows[1]!.id, bereich],
    );

    expect(await migrate(url)).toEqual(spaeter);

    const folien = await db.owner.query<{ id: string; art: string; vorlage: string | null }>(
      `SELECT f.id, f.art, f.vorlage FROM playlist_folien pf JOIN folien f ON f.id = pf.folie_id
        WHERE pf.playlist_id = $1 ORDER BY pf.position`,
      [p.rows[0]!.id],
    );
    expect(folien.rows.map((r) => [r.id, r.art, r.vorlage])).toEqual([
      [f.rows[0]!.id, 'seite', null],
      [f.rows[1]!.id, 'vorlage', 'monat'],
    ]);
    const s = await db.owner.query<{
      name: string;
      raster: string;
      zonen: unknown;
      dauer_ms: number;
    }>(
      'SELECT s.name, s.raster, s.zonen, s.dauer_ms FROM seiten s JOIN folien f ON f.seite_id = s.id',
    );
    expect(s.rows).toEqual([
      {
        name: 'Heute im Spielplan – Spielstätte A',
        raster: 'vollbild',
        zonen: [
          {
            art: 'baustein',
            baustein: 'heute',
            spielstaette: 'Spielstätte A',
            leer: 'ueberspringen',
          },
        ],
        dauer_ms: 15_000,
      },
    ]);
    await expect(
      db.owner.query(
        `INSERT INTO folien (bereich_id, art, vorlage, einstellungen, dauer_ms)
         VALUES ($1, 'vorlage', 'heute', '{}', 1000)`,
        [bereich],
      ),
    ).rejects.toThrow(/folien_vorlage_check/);
  });
});
