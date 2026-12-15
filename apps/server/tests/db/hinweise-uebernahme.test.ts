// Migration 0059: notes of playlists released for notes become bands at the groups those
// playlists run in; the groups allow notes; ended notes and the old slides go away. The
// migration also goes back.
import { readdirSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { runner } from 'node-pg-migrate';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createTestDb, type TestDb } from './setup.ts';

const DIR = fileURLToPath(new URL('../../migrations', import.meta.url));
// 0059 and every later migration: back to the state before 0059, then forward again
const AB_0059 = readdirSync(DIR).filter((f) => f.endsWith('.sql') && f >= '0059').length;
let db: TestDb;
const schritt = (direction: 'up' | 'down') =>
  runner({
    databaseUrl: db.ownerUrl,
    dir: DIR,
    direction,
    migrationsTable: 'pgmigrations',
    count: AB_0059,
    singleTransaction: true,
    log: () => undefined,
  });

beforeAll(async () => {
  db = await createTestDb();
});

afterAll(async () => {
  await db?.drop();
});

describe('Übernahme der alten Hinweise', () => {
  it('zurück auf Playlists und wieder vor zu Gruppen', async () => {
    await schritt('down');
    const q = (sql: string, p: unknown[] = []) => db.owner.query(sql, p);
    const a = (await q("SELECT id FROM bereiche WHERE kuerzel = 'oeffentlich'")).rows[0].id;
    const gruppe = (
      await q("INSERT INTO gruppen (bereich_id, name) VALUES ($1, 'Foyer') RETURNING id", [a])
    ).rows[0].id;
    const andere = (
      await q("INSERT INTO gruppen (bereich_id, name) VALUES ($1, 'Kantine') RETURNING id", [a])
    ).rows[0].id;
    const playlist = (
      await q(
        "INSERT INTO playlists (bereich_id, name, ausrichtung, hinweise) VALUES ($1, 'Foyer', 'beides', true) RETURNING id",
        [a],
      )
    ).rows[0].id;
    await q(
      `INSERT INTO zeitplan_eintraege (bereich_id, gruppe_id, playlist_id, tage, von, bis)
       VALUES ($1, $2, $3, '{1,2,3,4,5,6,7}', '08:00', '20:00')`,
      [a, gruppe, playlist],
    );
    const folie = async (titel: string, bis: string, pos: number) => {
      const f = await q(
        `INSERT INTO folien (bereich_id, art, vorlage, dauer_ms, einstellungen)
         VALUES ($1, 'vorlage', 'hinweis', 10000, $2) RETURNING id`,
        [a, JSON.stringify({ titel, text: null, symbol: 'wc', bis })],
      );
      await q(
        'INSERT INTO playlist_folien (playlist_id, folie_id, bereich_id, position) VALUES ($1, $2, $3, $4)',
        [playlist, f.rows[0].id, a, pos],
      );
    };
    await folie('Läuft noch', '2099-12-31', 0);
    await folie('Vorbei', '2020-01-01', 1);

    await schritt('up');
    const h = await q('SELECT titel, art, symbol, bis FROM hinweise');
    expect(h.rows.map((x) => [x.titel, x.art, x.symbol])).toEqual([['Läuft noch', 'band', 'wc']]);
    // up to the end of the day in Berlin
    expect((h.rows[0].bis as Date).toISOString()).toBe('2099-12-31T23:00:00.000Z');
    const g = await q('SELECT gruppe_id FROM hinweis_gruppen');
    expect(g.rows.map((x) => x.gruppe_id)).toEqual([gruppe]);
    const frei = await q('SELECT id FROM gruppen WHERE hinweise ORDER BY name');
    expect(frei.rows.map((x) => x.id)).toEqual([gruppe]);
    expect(andere).not.toBe(gruppe);
    expect((await q("SELECT 1 FROM folien WHERE vorlage = 'hinweis'")).rowCount).toBe(0);
    expect(
      (await q('SELECT 1 FROM playlist_folien WHERE playlist_id = $1', [playlist])).rowCount,
    ).toBe(0);
  });
});
