// Notes (migration 0047, 0.76.0): the role „Hinweise schreiben“ sees only playlists released
// for notes in its area, writes only notes there and nothing else – also not via SQL.
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { withContext, type DbContext } from '../../src/lib/server/db/context.ts';
import {
  getHinweis,
  hinweisAendern,
  hinweisAnlegen,
  hinweisLoeschen,
  hinweisPlaylists,
} from '../../src/lib/server/hinweise.ts';
import { createPlaylist, InhaltFehler, updatePlaylist } from '../../src/lib/server/inhalte.ts';
import { createTestDb, type TestDb } from './setup.ts';

const red = { id: '00000000-0000-4000-8000-000000000007', anzeigename: '[Name Redaktion]' };
const personal = { id: '00000000-0000-4000-8000-000000000009', anzeigename: '[Name Personal]' };
let db: TestDb;
let a: string;
let b: string;
let frei: string;
let gesperrt: string;
let fremd: string;
let medium: string;
const h = {
  titel: 'Garderobe oben geschlossen',
  text: 'Bitte die untere nutzen.',
  symbol: 'garderobe' as const,
  bis: '2099-12-31',
  ausrichtung: 'links' as const,
  senkrecht: 'mitte' as const,
};
const inBereich = <T>(bereich: string, fn: Parameters<typeof withContext<T>>[2]) =>
  withContext(db.appPool, { bereiche: [bereich], voll: false, standorte: [] }, fn);
const ctx = (bereiche: string[]): DbContext => ({
  bereiche: [],
  voll: false,
  standorte: [],
  hinweise: bereiche,
});
const alsPersonal = <T>(fn: Parameters<typeof withContext<T>>[2], bereiche = [a]) =>
  withContext(db.appPool, ctx(bereiche), fn);

beforeAll(async () => {
  db = await createTestDb();
  const r = await db.owner.query<{ id: string; kuerzel: string }>(
    "SELECT id, kuerzel FROM bereiche WHERE kuerzel IN ('oeffentlich', 'intern')",
  );
  a = r.rows.find((x) => x.kuerzel === 'oeffentlich')!.id;
  b = r.rows.find((x) => x.kuerzel === 'intern')!.id;
  const neu = (bereich: string, name: string) =>
    inBereich(bereich, async (c) => {
      const p = await createPlaylist(
        c,
        { bereichId: bereich, name, ausrichtung: 'beides' },
        red,
        null,
      );
      return p.id;
    });
  frei = await neu(a, 'Foyer');
  gesperrt = await neu(a, 'Marketing');
  fremd = await neu(b, 'Kantine');
  await inBereich(a, (c) =>
    updatePlaylist(c, frei, { name: 'Foyer', ausrichtung: 'beides', hinweise: true }, red, null),
  );
  await inBereich(b, (c) =>
    updatePlaylist(c, fremd, { name: 'Kantine', ausrichtung: 'beides', hinweise: true }, red, null),
  );
  await db.owner.query(
    `INSERT INTO dateien (sha256, mime, groesse) VALUES ($1, 'image/webp', 100) ON CONFLICT DO NOTHING`,
    ['a'.repeat(64)],
  );
  medium = (
    await db.owner.query<{ id: string }>(
      `INSERT INTO medien (bereich_id, name, art, original, status)
       VALUES ($1, 'Plakat', 'bild', '${'a'.repeat(64)}', 'fertig') RETURNING id`,
      [a],
    )
  ).rows[0]!.id;
  const f = await db.owner.query<{ id: string }>(
    "INSERT INTO folien (bereich_id, art, medium_id, dauer_ms) VALUES ($1, 'bild', $2, 10000) RETURNING id",
    [a, medium],
  );
  await db.owner.query(
    'INSERT INTO playlist_folien (playlist_id, folie_id, bereich_id, position) VALUES ($1, $2, $3, 0)',
    [frei, f.rows[0]!.id, a],
  );
});

afterAll(async () => {
  await db?.drop();
});

describe('Hinweise', () => {
  it('die Rolle sieht nur freigegebene Playlists des eigenen Bereichs', async () => {
    const liste = await alsPersonal((c) => hinweisPlaylists(c));
    expect(liste.map((p) => p.name)).toEqual(['Foyer']);
    const playlists = await alsPersonal((c) => c.query('SELECT id FROM playlists'));
    expect(playlists.rows.map((x) => x.id)).toEqual([frei]);
    expect((await alsPersonal((c) => c.query('SELECT id FROM medien'))).rowCount).toBe(0);
    expect((await alsPersonal((c) => c.query('SELECT id FROM folien'))).rowCount).toBe(0);
  });

  it('legt am Ende an, ändert und löscht – mit Protokoll und lückenlosen Positionen', async () => {
    const id = await alsPersonal((c) => hinweisAnlegen(c, frei, h, personal, null));
    const zweiter = await alsPersonal((c) =>
      hinweisAnlegen(c, frei, { ...h, titel: 'Zweiter' }, personal, null),
    );
    const g = await alsPersonal((c) => getHinweis(c, id));
    expect(g).toMatchObject({ titel: h.titel, symbol: 'garderobe', position: 1 });
    await alsPersonal((c) =>
      hinweisAendern(c, id, { ...h, text: null, symbol: null }, personal, null),
    );
    expect(await alsPersonal((c) => getHinweis(c, id))).toMatchObject({ text: null, symbol: null });
    await alsPersonal((c) => hinweisLoeschen(c, id, personal, null));
    expect(await alsPersonal((c) => getHinweis(c, id))).toBeNull();
    const pos = await db.owner.query<{ folie_id: string; position: number }>(
      'SELECT folie_id, position FROM playlist_folien WHERE playlist_id = $1 ORDER BY position',
      [frei],
    );
    expect(pos.rows.map((x) => x.position)).toEqual([0, 1]);
    expect(pos.rows[1]!.folie_id).toBe(zweiter);
    const log = await db.owner.query<{ aktion: string }>(
      "SELECT aktion FROM audit_log WHERE aktion LIKE 'hinweis_%' ORDER BY id",
    );
    expect(log.rows.map((x) => x.aktion)).toEqual([
      'hinweis_angelegt',
      'hinweis_angelegt',
      'hinweis_geaendert',
      'hinweis_geloescht',
    ]);
  });

  it('nicht freigegebene oder fremde Playlists bleiben zu', async () => {
    await expect(
      alsPersonal((c) => hinweisAnlegen(c, gesperrt, h, personal, null)),
    ).rejects.toThrow(InhaltFehler);
    await expect(alsPersonal((c) => hinweisAnlegen(c, fremd, h, personal, null))).rejects.toThrow(
      InhaltFehler,
    );
    // the editor of the area may write notes into released playlists, too
    const id = await inBereich(b, (c) => hinweisAnlegen(c, fremd, h, red, null));
    expect(await alsPersonal((c) => getHinweis(c, id))).toBeNull();
  });

  it('auch per SQL nur Hinweise: keine anderen Folien, Playlists oder Positionen', async () => {
    await expect(
      alsPersonal((c) =>
        c.query("INSERT INTO folien (bereich_id, art, medium_id) VALUES ($1, 'bild', $2)", [
          a,
          medium,
        ]),
      ),
    ).rejects.toThrow(/row-level security/);
    const geaendert = await alsPersonal((c) =>
      c.query("UPDATE playlists SET name = 'X' WHERE id = $1", [frei]),
    );
    expect(geaendert.rowCount).toBe(0);
    const verschoben = await alsPersonal((c) =>
      c.query('UPDATE playlist_folien SET position = position + 10 WHERE playlist_id = $1', [frei]),
    );
    expect(verschoben.rowCount).toBe(0);
    const weg = await alsPersonal((c) =>
      c.query('DELETE FROM playlist_folien WHERE playlist_id = $1 AND position = 0', [frei]),
    );
    expect(weg.rowCount).toBe(0);
    await expect(
      alsPersonal((c) => c.query('SELECT hinweise_luecke_schliessen($1)', [gesperrt])),
    ).rejects.toThrow(/Keine Berechtigung/);
  });
});
