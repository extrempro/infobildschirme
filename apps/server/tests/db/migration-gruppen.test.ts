// Migration 0045 (0.73.0): the venues a group showed through its former display groups move to
// its entries „Bei Vorstellung“, its shutdown time and the template slides of its playlists
// (marked „Bitte prüfen“); the kinds of performance are counted.
import { readdirSync } from 'node:fs';
import { runner } from 'node-pg-migrate';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { MIGRATIONS_DIR } from '../../src/lib/server/db/migrate.ts';
import { createTestDb, type TestDb } from './setup.ts';

let db: TestDb;
let url: string;
/** 0045 and every migration after it. */
const spaeter = readdirSync(MIGRATIONS_DIR).filter((f) => f.endsWith('.sql') && f >= '0045').length;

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

describe('Migration 0045', () => {
  it('übernimmt die Spielstätten der Anzeigegruppen und zählt die Terminarten', async () => {
    await schritt('down');
    const q = db.owner;
    const bereich = (
      await q.query<{ id: string }>("SELECT id FROM bereiche WHERE kuerzel = 'oeffentlich'")
    ).rows[0]!.id;
    const g = await q.query<{ id: string; name: string }>(
      `INSERT INTO gruppen (bereich_id, name, anzeigegruppen, abschalt_von, abschalt_bis,
                            abschalt_verlaengern)
       VALUES ($1, 'Gruppe A', '{AG 1}', '23:00', '06:00', true),
              ($1, 'Gruppe B', '{AG 2}', NULL, NULL, false),
              ($1, 'Gruppe C', '{}', NULL, NULL, false)
       RETURNING id, name`,
      [bereich],
    );
    const gruppe = (n: string) => g.rows.find((r) => r.name === n)!.id;
    const prod = await q.query<{ id: string }>(
      "INSERT INTO spielplan_produktionen (schluessel, titel) VALUES (md5('mig-x'), 'Produktion X') RETURNING id",
    );
    await q.query(
      `INSERT INTO spielplan_termine (auff_nr, produktion_id, beginn, spielstaette, terminart,
                                      anzeigegruppen)
       VALUES ('m1', $1, now() + interval '1 day', 'Spielstätte A', 'Premiere', '{AG 1}'),
              ('m2', $1, now() + interval '2 days', 'Spielstätte B', 'Vorstellung', '{AG 1,AG 2}'),
              ('m3', $1, now() + interval '3 days', 'Spielstätte C', 'Vorstellung', '{AG 3}')`,
      [prod.rows[0]!.id],
    );
    const p = await q.query<{ id: string }>(
      `INSERT INTO playlists (bereich_id, name, ausrichtung) VALUES ($1, 'Abend', 'beides'),
              ($1, 'Ohne Zeitplan', 'beides') RETURNING id`,
      [bereich],
    );
    const [abend, frei] = p.rows.map((r) => r.id) as [string, string];
    const f = await q.query<{ id: string }>(
      `INSERT INTO folien (bereich_id, art, vorlage, einstellungen, dauer_ms)
       VALUES ($1, 'vorlage', 'monat', '{"leer": "hinweis"}', 12000),
              ($1, 'vorlage', 'auswahl', '{"spielstaetten": ["Spielstätte C"], "sparten": []}', 12000),
              ($1, 'vorlage', 'monat', '{"leer": "hinweis"}', 12000)
       RETURNING id`,
      [bereich],
    );
    const [monat, auswahl, monatFrei] = f.rows.map((r) => r.id) as [string, string, string];
    await q.query(
      `INSERT INTO playlist_folien (bereich_id, playlist_id, folie_id, position)
       VALUES ($1, $2, $3, 0), ($1, $2, $4, 1), ($1, $5, $6, 0)`,
      [bereich, abend, monat, auswahl, frei, monatFrei],
    );
    await q.query(
      `INSERT INTO zeitplan_eintraege (bereich_id, gruppe_id, playlist_id, art, modus, tage)
       VALUES ($1, $2, $4, 'standard', 'spielplan', '{1,2,3,4,5,6,7}'),
              ($1, $3, $4, 'standard', 'spielplan', '{1,2,3,4,5,6,7}')`,
      [bereich, gruppe('Gruppe A'), gruppe('Gruppe C'), abend],
    );

    // a wayfinding view with its own time on a screen of Gruppe A
    const w = await q.query<{ id: string }>(
      `INSERT INTO wegweiser (bereich_id, name, abschalt_modus, abschalt_von, abschalt_bis,
                              abschalt_verlaengern)
       VALUES ($1, 'Wegweiser A', 'eigen', '23:00', '06:00', true) RETURNING id`,
      [bereich],
    );
    const ort = await q.query<{ id: string }>(
      "INSERT INTO standorte (kuerzel, name) VALUES ('standort-m', 'Standort M') RETURNING id",
    );
    await q.query(
      `INSERT INTO bildschirme (bereich_id, gruppe_id, standort_id, name, ausrichtung, aufloesung,
                                wegweiser_id)
       VALUES ($1, $2, $3, 'Wegweiser-Test', 'quer', '1920x1080', $4)`,
      [bereich, gruppe('Gruppe A'), ort.rows[0]!.id, w.rows[0]!.id],
    );

    await schritt('up');

    const ww = await q.query<{ abschalt_spielstaetten: string[] }>(
      'SELECT abschalt_spielstaetten FROM wegweiser WHERE id = $1',
      [w.rows[0]!.id],
    );
    expect(ww.rows[0]!.abschalt_spielstaetten).toEqual(['Spielstätte A', 'Spielstätte B']);

    const gr = await q.query<{ name: string; abschalt_spielstaetten: string[] }>(
      'SELECT name, abschalt_spielstaetten FROM gruppen WHERE bereich_id = $1 ORDER BY name',
      [bereich],
    );
    // only where the shutdown time is extended
    expect(gr.rows.map((r) => [r.name, r.abschalt_spielstaetten])).toEqual([
      ['Gruppe A', ['Spielstätte A', 'Spielstätte B']],
      ['Gruppe B', []],
      ['Gruppe C', []],
    ]);
    const e = await q.query<{ gruppe_id: string; spielstaetten: string[] }>(
      "SELECT gruppe_id, spielstaetten FROM zeitplan_eintraege WHERE modus = 'spielplan'",
    );
    expect(new Map(e.rows.map((r) => [r.gruppe_id, r.spielstaetten]))).toEqual(
      new Map([
        [gruppe('Gruppe A'), ['Spielstätte A', 'Spielstätte B']],
        [gruppe('Gruppe C'), []],
      ]),
    );
    const fo = await q.query<{ id: string; einstellungen: Record<string, unknown> }>(
      'SELECT id, einstellungen FROM folien WHERE id = ANY ($1::uuid[])',
      [[monat, auswahl, monatFrei]],
    );
    const e_ = new Map(fo.rows.map((r) => [r.id, r.einstellungen]));
    // the union over the groups the playlist runs in, to be confirmed
    expect(e_.get(monat)).toMatchObject({
      spielstaetten: ['Spielstätte A', 'Spielstätte B'],
      pruefen: true,
    });
    // an own selection stays
    expect(e_.get(auswahl)).toEqual({ spielstaetten: ['Spielstätte C'], sparten: [] });
    // a playlist without a schedule: empty = all, still to be confirmed
    expect(e_.get(monatFrei)).toMatchObject({ spielstaetten: [], pruefen: true });

    const t = await q.query('SELECT terminart, termine, ausblenden FROM terminarten ORDER BY 1');
    expect(t.rows).toEqual([
      { terminart: 'Premiere', termine: 1, ausblenden: false },
      { terminart: 'Vorstellung', termine: 2, ausblenden: false },
    ]);
  });
});
