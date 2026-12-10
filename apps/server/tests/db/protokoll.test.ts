// Verwaltung › Protokoll (spec 12.1): filter, visibility per area (RLS), export logged,
// retention only within the limits.
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { withContext, type DbContext } from '../../src/lib/server/db/context.ts';
import {
  aufbewahrung,
  aufbewahrungSetzen,
  exportieren,
  filterAus,
  suchen,
} from '../../src/lib/server/protokoll.ts';
import { createTestDb, type TestDb } from './setup.ts';

const it_ = { id: '00000000-0000-4000-8000-000000000001', anzeigename: '[Name IT]' };
let db: TestDb;
let a: string;
let b: string;
let voll: DbContext;
const f = (q: string) => filterAus(new URLSearchParams(q));

beforeAll(async () => {
  db = await createTestDb();
  const r = await db.owner.query<{ id: string; kuerzel: string }>(
    'SELECT id, kuerzel FROM bereiche',
  );
  a = r.rows.find((x) => x.kuerzel === 'oeffentlich')!.id;
  b = r.rows.find((x) => x.kuerzel !== 'oeffentlich')!.id;
  voll = { bereiche: r.rows.map((x) => x.id), voll: true, standorte: [] };
  await db.owner.query(
    `INSERT INTO audit_log (zeit, anzeigename, bereich_id, modul, aktion, objekt, ergebnis, details) VALUES
       ('2026-12-01 10:00+01', '[Name A]', $1, 'inhalte', 'playlist_angelegt', 'Playlist A', 'ok', '{"name":"Foyer"}'),
       ('2026-12-05 23:30+01', '[Name B]', $2, 'inhalte', 'playlist_angelegt', 'Playlist B', 'ok', null),
       ('2026-12-06 00:30+01', '[Name A]', NULL, 'anmeldung', 'fehlversuch', NULL, 'abgelehnt', '{"grund":"50% falsch"}')`,
    [a, b],
  );
});

afterAll(async () => {
  await db?.drop();
});

describe('Protokoll-Seite', () => {
  it('filtert nach Tagen (Ortszeit), Bereich, Art, Ergebnis und Suche', async () => {
    const s = (q: string) => withContext(db.appPool, voll, (c) => suchen(c, f(q), 1));
    expect((await s('von=2026-12-05&bis=2026-12-05')).eintraege.map((e) => e.objekt)).toEqual([
      'Playlist B',
    ]);
    expect((await s('bereich=ohne')).eintraege.map((e) => e.aktion)).toContain('fehlversuch');
    expect((await s(`bereich=${a}&modul=inhalte`)).anzahl).toBe(1);
    expect((await s('ergebnis=abgelehnt')).anzahl).toBe(1);
    expect((await s('suche=foyer')).eintraege.map((e) => e.objekt)).toEqual(['Playlist A']);
    expect((await s('suche=50%25')).anzahl).toBe(1);
  });

  it('ohne volle Sicht nur der eigene Bereich (RLS)', async () => {
    const nurA = { bereiche: [a], voll: false, standorte: [] };
    const r = await withContext(db.appPool, nurA, (c) =>
      suchen(c, f('von=2026-12-01&bis=2026-12-31'), 1),
    );
    expect(r.eintraege.map((e) => e.objekt)).toEqual(['Playlist A']);
  });

  it('Export steht selbst im Protokoll; Aufbewahrung nur 30–3650 Tage', async () => {
    const zeilen = await withContext(db.appPool, voll, (c) =>
      exportieren(c, f('modul=inhalte'), it_, null),
    );
    expect(zeilen).toHaveLength(2);
    const log = await db.owner.query<{
      details: { anzahl: number; filter: Record<string, string> };
    }>("SELECT details FROM audit_log WHERE modul = 'protokoll' AND aktion = 'exportiert'");
    expect(log.rows[0]!.details).toEqual({ anzahl: 2, filter: { modul: 'inhalte' } });
    await expect(
      withContext(db.appPool, voll, (c) => aufbewahrungSetzen(c, 10, it_, null)),
    ).rejects.toThrow(/zwischen 30 und 3650/);
    await withContext(db.appPool, voll, (c) => aufbewahrungSetzen(c, 365, it_, null));
    expect(await withContext(db.appPool, voll, (c) => aufbewahrung(c))).toBe(365);
  });
});
