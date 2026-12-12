// Groups as place plus schedule (0.73.0): cards, rename with description, what else applies.
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { updateGruppe } from '../../src/lib/server/bildschirme.ts';
import { withContext, type DbContext } from '../../src/lib/server/db/context.ts';
import { gruppenKarten, zusaetzlich } from '../../src/lib/server/gruppen-seite.ts';
import { createAusnahme, setAbschaltzeit } from '../../src/lib/server/inhalte.ts';
import { createTestDb, type TestDb } from './setup.ts';

const it_ = { id: '00000000-0000-4000-8000-000000000001', anzeigename: '[Name IT]' };
let db: TestDb;
let bereichA: string;
let bereichB: string;
let foyer: string;
let kasse: string;
const ctx = (bereiche: string[], voll = false): DbContext => ({ bereiche, voll, standorte: [] });
const inA = <T>(fn: Parameters<typeof withContext<T>>[2]) =>
  withContext(db.appPool, ctx([bereichA]), fn);

const heute = () =>
  new Intl.DateTimeFormat('sv-SE', { timeZone: 'Europe/Berlin' }).format(new Date());

beforeAll(async () => {
  db = await createTestDb();
  const { rows } = await db.owner.query<{ id: string; kuerzel: string }>(
    "SELECT id, kuerzel FROM bereiche WHERE kuerzel IN ('oeffentlich', 'intern')",
  );
  bereichA = rows.find((r) => r.kuerzel === 'oeffentlich')!.id;
  bereichB = rows.find((r) => r.kuerzel === 'intern')!.id;
  const g = await db.owner.query<{ id: string; name: string }>(
    `INSERT INTO gruppen (bereich_id, name) VALUES ($1, 'Foyer'), ($1, 'Kasse') RETURNING id, name`,
    [bereichA],
  );
  foyer = g.rows.find((r) => r.name === 'Foyer')!.id;
  kasse = g.rows.find((r) => r.name === 'Kasse')!.id;
});

afterAll(async () => {
  await db?.drop();
});

describe('Gruppe bearbeiten', () => {
  it('benennt um, setzt die Beschreibung und protokolliert', async () => {
    await inA((c) =>
      updateGruppe(c, foyer, { name: 'Foyer Ost', beschreibung: 'Eingangsbereich' }, it_, null),
    );
    const g = await db.owner.query('SELECT name, beschreibung FROM gruppen WHERE id = $1', [foyer]);
    expect(g.rows[0]).toEqual({ name: 'Foyer Ost', beschreibung: 'Eingangsbereich' });
    // unchanged: no second entry
    await inA((c) =>
      updateGruppe(c, foyer, { name: 'Foyer Ost', beschreibung: 'Eingangsbereich' }, it_, null),
    );
    const log = await db.owner.query<{ details: unknown }>(
      "SELECT details FROM audit_log WHERE aktion = 'gruppe_bearbeitet' AND objekt = $1",
      [foyer],
    );
    expect(log.rows.map((r) => r.details)).toEqual([
      {
        vorher: { name: 'Foyer', beschreibung: null },
        nachher: { name: 'Foyer Ost', beschreibung: 'Eingangsbereich' },
      },
    ]);
  });

  it('kein doppelter Name im Bereich; ein anderer Bereich findet die Gruppe nicht', async () => {
    await expect(
      inA((c) => updateGruppe(c, kasse, { name: 'Foyer Ost', beschreibung: null }, it_, null)),
    ).rejects.toThrow(/schon eine Gruppe mit diesem Namen/);
    await expect(
      withContext(db.appPool, ctx([bereichB]), (c) =>
        updateGruppe(c, kasse, { name: 'Fremd', beschreibung: null }, it_, null),
      ),
    ).rejects.toThrow(/gibt es nicht mehr/);
    const g = await db.owner.query('SELECT name FROM gruppen WHERE id = $1', [kasse]);
    expect(g.rows[0].name).toBe('Kasse');
  });
});

describe('Karten und was zusätzlich wirkt', () => {
  it('Karten mit Abschaltzeit und Spielstätten; nur sichtbare Gruppen', async () => {
    await inA((c) =>
      setAbschaltzeit(
        c,
        kasse,
        {
          aus_ab: '19:00',
          an_um: '08:00',
          wochenende: true,
          verlaengern: true,
          spielstaetten: ['Spielstätte A'],
        },
        it_,
        null,
      ),
    );
    const k = await inA((c) => gruppenKarten(c, heute(), 600));
    expect(k.map((x) => [x.name, x.beschreibung, x.abschaltzeit])).toEqual([
      ['Foyer Ost', 'Eingangsbereich', null],
      ['Kasse', null, '19:00–08:00 · Wochenende aus · bei Vorstellungen an (Spielstätte A)'],
    ]);
    expect(k[0]!.jetzt).toMatchObject({ ebene: 'rueckfall' });
    expect(
      await withContext(db.appPool, ctx([bereichB]), (c) => gruppenKarten(c, heute(), 0)),
    ).toEqual([]);
  });

  it('Ausnahmen des Bereichs und der Gruppe, Mitnutzung auf ihren Bildschirmen', async () => {
    await inA((c) =>
      createAusnahme(
        c,
        {
          bereichId: bereichA,
          gruppeId: null,
          name: 'Spielpause',
          von: heute(),
          bis: heute(),
          wirkung: 'rueckfall',
        },
        it_,
        null,
      ),
    );
    await inA((c) =>
      createAusnahme(
        c,
        {
          bereichId: bereichA,
          gruppeId: kasse,
          name: 'Umbau',
          von: heute(),
          bis: heute(),
          wirkung: 'aus',
        },
        it_,
        null,
      ),
    );
    const ort = await db.owner.query<{ id: string }>(
      "INSERT INTO standorte (kuerzel, name) VALUES ('standort-g', 'Standort G') RETURNING id",
    );
    const b = await db.owner.query<{ id: string }>(
      `INSERT INTO bildschirme (bereich_id, gruppe_id, standort_id, name, ausrichtung, aufloesung)
       VALUES ($1, $2, $3, 'Foyer Links', 'quer', '1920x1080') RETURNING id`,
      [bereichA, foyer, ort.rows[0]!.id],
    );
    const p = await db.owner.query<{ id: string }>(
      "INSERT INTO playlists (bereich_id, name, ausrichtung) VALUES ($1, 'Intern', 'beides') RETURNING id",
      [bereichB],
    );
    await db.owner.query(
      `INSERT INTO bildschirm_mitnutzung (bildschirm_id, bereich_id, playlist_id, tage, von, bis, haeufigkeit)
       VALUES ($1, $2, $3, '{1,2,3,4,5}', '12:00', '14:00', 5)`,
      [b.rows[0]!.id, bereichB, p.rows[0]!.id],
    );
    const voll = (g: string) =>
      withContext(db.appPool, ctx([bereichA, bereichB], true), (c) =>
        zusaetzlich(c, g, bereichA, heute()),
      );
    const f = await voll(foyer);
    expect(f.ausnahmen.map((x) => [x.name, x.alle])).toEqual([['Spielpause', true]]);
    expect(f.mitnutzung).toEqual([
      expect.objectContaining({
        bildschirm: 'Foyer Links',
        tage: 'Mo–Fr',
        von: '12:00',
        bis: '14:00',
        haeufigkeit: 5,
      }),
    ]);
    const k = await voll(kasse);
    expect(k.ausnahmen.map((x) => [x.name, x.alle]).sort()).toEqual([
      ['Spielpause', true],
      ['Umbau', false],
    ]);
    expect(k.mitnutzung).toEqual([]);
    expect(k.kampagnen).toEqual([]);
  });
});
