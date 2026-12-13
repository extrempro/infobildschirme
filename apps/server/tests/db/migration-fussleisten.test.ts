// Migration 0052: the foot zones of pages become named foot strips of their area (equal ones
// merged), pages lose the zone, playlists take over the most common one and are marked for
// checking when their pages had different ones.
import { readdirSync } from 'node:fs';
import { runner } from 'node-pg-migrate';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { MIGRATIONS_DIR, migrate } from '../../src/lib/server/db/migrate.ts';
import { createTestDb, type TestDb } from './setup.ts';

let db: TestDb;
const spaeter = readdirSync(MIGRATIONS_DIR)
  .filter((f) => f.endsWith('.sql') && f >= '0052')
  .map((f) => f.replace(/\.sql$/, ''))
  .sort();
let url: string;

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

const text = { art: 'text', titel: 'Titel', text: null, symbol: null };
const fuss = (teile: Record<string, boolean>) => ({
  art: 'fuss',
  logo: false,
  uhr: false,
  vorstellung: false,
  adresse: false,
  ...teile,
});

describe('Migration 0052', () => {
  it('macht aus Fußzonen benannte Fußleisten der Playlists', async () => {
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
    const seite = async (name: string, raster: string, zonen: unknown[]) =>
      (
        await db.owner.query<{ id: string }>(
          `INSERT INTO seiten (bereich_id, name, raster, zonen) VALUES ($1, $2, $3, $4) RETURNING id`,
          [bereich, name, raster, JSON.stringify(zonen)],
        )
      ).rows[0]!.id;
    const s1 = await seite('Seite A', 'fuss', [text, fuss({ logo: true, uhr: true })]);
    const s2 = await seite('Seite B', 'seite_fuss', [text, text, fuss({ uhr: true, logo: true })]);
    const s3 = await seite('Seite C', 'fuss', [
      text,
      fuss({ logo: true, uhr: true, vorstellung: true, adresse: true }),
    ]);
    const playlist = async (name: string, seiten: string[]) => {
      const p = (
        await db.owner.query<{ id: string }>(
          `INSERT INTO playlists (bereich_id, name, ausrichtung) VALUES ($1, $2, 'beides') RETURNING id`,
          [bereich, name],
        )
      ).rows[0]!.id;
      for (const [i, s] of seiten.entries()) {
        const f = (
          await db.owner.query<{ id: string }>(
            `INSERT INTO folien (bereich_id, art, seite_id) VALUES ($1, 'seite', $2) RETURNING id`,
            [bereich, s],
          )
        ).rows[0]!.id;
        await db.owner.query(
          `INSERT INTO playlist_folien (playlist_id, folie_id, bereich_id, position) VALUES ($1, $2, $3, $4)`,
          [p, f, bereich, i],
        );
      }
      return p;
    };
    const eins = await playlist('Eins', [s1, s2]);
    const zwei = await playlist('Zwei', [s1, s3, s3]);

    expect(await migrate(url)).toEqual(spaeter);

    const leisten = await db.owner.query<{ id: string; name: string; plaetze: string[] }>(
      'SELECT id, name, plaetze FROM fussleisten ORDER BY name',
    );
    expect(leisten.rows.map((r) => [r.name, r.plaetze])).toEqual([
      ['Fußleiste von Seite A', ['logo', 'leer', 'uhr']],
      ['Fußleiste von Seite C', ['logo', 'uhr', 'vorstellung']],
    ]);
    const s = await db.owner.query<{ name: string; raster: string; n: number }>(
      'SELECT name, raster, jsonb_array_length(zonen) AS n FROM seiten ORDER BY name',
    );
    expect(s.rows).toEqual([
      { name: 'Seite A', raster: 'vollbild', n: 1 },
      { name: 'Seite B', raster: 'seite', n: 2 },
      { name: 'Seite C', raster: 'vollbild', n: 1 },
    ]);
    const p = await db.owner.query<{ id: string; f: string; pruefen: boolean }>(
      `SELECT p.id, f.name AS f, p.fussleiste_pruefen AS pruefen
         FROM playlists p JOIN fussleisten f ON f.id = p.fussleiste_id WHERE p.id = ANY ($1)`,
      [[eins, zwei]],
    );
    expect(Object.fromEntries(p.rows.map((r) => [r.id, [r.f, r.pruefen]]))).toEqual({
      [eins]: ['Fußleiste von Seite A', false],
      [zwei]: ['Fußleiste von Seite C', true],
    });
    await expect(
      db.owner.query(
        `INSERT INTO seiten (bereich_id, name, raster, zonen) VALUES ($1, 'X', 'fuss', '[{}]')`,
        [bereich],
      ),
    ).rejects.toThrow();
  });
});
