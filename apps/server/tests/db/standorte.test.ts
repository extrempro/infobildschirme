// Locations (0.91.0): overview with counts, detail, rename, move screens, delete when empty.
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { withContext, type DbContext } from '../../src/lib/server/db/context.ts';
import {
  BildschirmFehler,
  createStandort,
  deleteStandort,
} from '../../src/lib/server/bildschirme.ts';
import {
  bildschirmeVerschieben,
  kuerzelAusName,
  standortDetail,
  standorteUebersicht,
  updateStandort,
} from '../../src/lib/server/standorte.ts';
import { createTestDb, type TestDb } from './setup.ts';

const it_ = { id: '00000000-0000-4000-8000-000000000001', anzeigename: '[Name IT]' };
let db: TestDb;
let voll: DbContext = { bereiche: [], voll: true, standorte: [] };
const alsIt = <T>(fn: Parameters<typeof withContext<T>>[2]) => withContext(db.appPool, voll, fn);

beforeAll(async () => {
  db = await createTestDb();
  // the IT sees every area (as in mitKontext)
  const b = await db.owner.query<{ id: string }>('SELECT id FROM bereiche');
  voll = { bereiche: b.rows.map((r) => r.id), voll: true, standorte: [] };
});
afterAll(async () => {
  await db?.drop();
});

describe('Standorte', () => {
  it('Übersicht, Detail, Umbenennen, Verschieben, Löschen', async () => {
    await alsIt((c) => createStandort(c, { kuerzel: 'st-a', name: 'Standort A' }, it_, null));
    await alsIt((c) => createStandort(c, { kuerzel: 'st-b', name: 'Standort B' }, it_, null));
    const ids = Object.fromEntries(
      (
        await db.owner.query<{ id: string; kuerzel: string }>('SELECT id, kuerzel FROM standorte')
      ).rows.map((r) => [r.kuerzel, r.id]),
    );
    const bereich = (
      await db.owner.query<{ id: string }>("SELECT id FROM bereiche WHERE kuerzel = 'oeffentlich'")
    ).rows[0]!.id;
    const gruppe = (
      await db.owner.query<{ id: string }>(
        "INSERT INTO gruppen (bereich_id, name) VALUES ($1, 'Foyer') RETURNING id",
        [bereich],
      )
    ).rows[0]!.id;
    const bs = async (name: string, heartbeat: string | null) =>
      (
        await db.owner.query<{ id: string }>(
          `INSERT INTO bildschirme (name, bereich_id, gruppe_id, standort_id, letzter_heartbeat, ausrichtung)
           VALUES ($1, $2, $3, $4, $5, 'quer') RETURNING id`,
          [name, bereich, gruppe, ids['st-a'], heartbeat],
        )
      ).rows[0]!.id;
    const eins = await bs('Eins', new Date().toISOString());
    const zwei = await bs('Zwei', null);

    const u = await alsIt((c) => standorteUebersicht(c));
    const a = u.find((x) => x.kuerzel === 'st-a')!;
    expect(a).toMatchObject({
      bildschirme: 2,
      zustaende: { online: 1, warnung: 0, aus: 1 },
      gruppen: ['Foyer'],
      pflege: 0,
    });

    const d = (await alsIt((c) => standortDetail(c, ids['st-a']!)))!;
    expect(d.gruppen).toHaveLength(1);
    expect(d.gruppen[0]!.bildschirme.map((b) => [b.name, b.status])).toEqual([
      ['Eins', 'online'],
      ['Zwei', 'nie_verbunden'],
    ]);
    expect(d.loeschenGesperrt).toMatch(/Bildschirme/);

    // rename; a code in use is refused
    await expect(
      alsIt((c) => updateStandort(c, ids['st-a']!, { kuerzel: 'st-b', name: 'X' }, it_, null)),
    ).rejects.toThrow(BildschirmFehler);
    await alsIt((c) =>
      updateStandort(c, ids['st-a']!, { kuerzel: 'st-a2', name: 'Standort A2' }, it_, null),
    );

    // move both, then A2 can be deleted
    await expect(
      alsIt((c) => bildschirmeVerschieben(c, ids['st-a']!, [eins], ids['st-a']!, it_, null)),
    ).rejects.toThrow(/anderen Standort/);
    expect(
      await alsIt((c) =>
        bildschirmeVerschieben(c, ids['st-a']!, [eins, zwei], ids['st-b']!, it_, null),
      ),
    ).toBe(2);
    await expect(
      alsIt((c) => bildschirmeVerschieben(c, ids['st-a']!, [eins], ids['st-b']!, it_, null)),
    ).rejects.toThrow(/nicht mehr an diesem Standort/);
    expect((await alsIt((c) => standortDetail(c, ids['st-a']!)))!.loeschenGesperrt).toBeNull();
    await alsIt((c) => deleteStandort(c, ids['st-a']!, it_, null));
    expect(await alsIt((c) => standortDetail(c, ids['st-a']!))).toBeNull();

    const audit = await db.owner.query<{ aktion: string }>(
      "SELECT aktion FROM audit_log WHERE modul = 'verwaltung' AND aktion LIKE '%standort%' OR aktion = 'bildschirme_verschoben' ORDER BY id",
    );
    expect(audit.rows.map((r) => r.aktion)).toEqual(
      expect.arrayContaining([
        'standort_geaendert',
        'bildschirme_verschoben',
        'standort_geloescht',
      ]),
    );
  });

  it('Kürzel aus dem Namen', () => {
    expect(kuerzelAusName('Standort Ü-Nord')).toBe('standort-ue-nord');
    expect(kuerzelAusName('  --A  ')).toBe('a');
  });
});
