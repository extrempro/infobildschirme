// Pages (migration 0035): own collection per area with RLS, media of zones protected from
// deletion, pages only in playlists of their area, and their slides in the manifest.
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { withContext, type DbContext } from '../../src/lib/server/db/context.ts';
import {
  createMedium,
  createPlaylist,
  deleteMedium,
  getPlaylist,
  InhaltFehler,
} from '../../src/lib/server/inhalte.ts';
import {
  addSeite,
  createSeite,
  deleteSeite,
  getSeite,
  leereZone,
  listSeiten,
  updateSeite,
  type SeiteEingabe,
} from '../../src/lib/server/seiten.ts';
import { createTestDb, type TestDb } from './setup.ts';

const red = { id: '00000000-0000-4000-8000-000000000002', anzeigename: '[Name Redaktion]' };
let db: TestDb;
let bereichA: string;
let bereichB: string;
const ctx = (bereiche: string[]): DbContext => ({ bereiche, voll: false, standorte: [] });
const inA = <T>(fn: Parameters<typeof withContext<T>>[2]) =>
  withContext(db.appPool, ctx([bereichA]), fn);
const inB = <T>(fn: Parameters<typeof withContext<T>>[2]) =>
  withContext(db.appPool, ctx([bereichB]), fn);

const text = (titel: string): SeiteEingabe => ({
  name: titel,
  raster: 'fuss',
  dauer_s: 12,
  zonen: [{ art: 'text', oberzeile: null, titel, text: null, hinweis: null }, leereZone('fuss')],
});

beforeAll(async () => {
  db = await createTestDb();
  const { rows } = await db.owner.query<{ id: string; kuerzel: string }>(
    "SELECT id, kuerzel FROM bereiche WHERE kuerzel IN ('oeffentlich', 'intern')",
  );
  bereichA = rows.find((r) => r.kuerzel === 'oeffentlich')!.id;
  bereichB = rows.find((r) => r.kuerzel === 'intern')!.id;
});

afterAll(async () => {
  await db?.drop();
});

describe('Seiten', () => {
  it('sieht und ändert nur der eigene Bereich', async () => {
    const s = await inA((c) => createSeite(c, bereichA, text('Hinweis A'), red, null));
    await inB((c) => createSeite(c, bereichB, text('Hinweis B'), red, null));
    expect((await inA((c) => listSeiten(c))).map((x) => x.name)).toEqual(['Hinweis A']);
    expect(await inB((c) => getSeite(c, s.id))).toBeNull();
    await expect(inB((c) => updateSeite(c, s.id, text('Fremd'), red, null))).rejects.toThrow(
      InhaltFehler,
    );
    // writing into another area is refused by the database
    await expect(inB((c) => createSeite(c, bereichA, text('Fremd'), red, null))).rejects.toThrow();
    const audit = await db.owner.query<{ aktion: string }>(
      "SELECT aktion FROM audit_log WHERE aktion LIKE 'seite_%' ORDER BY id",
    );
    expect(audit.rows.map((r) => r.aktion)).toEqual(['seite_angelegt', 'seite_angelegt']);
  });

  it('Medien der Zonen: nur aus dem Bereich, gegen Löschen geschützt', async () => {
    const m = await inA((c) =>
      createMedium(
        c,
        {
          bereichId: bereichA,
          name: 'Plakat',
          art: 'bild',
          datei: { sha256: 'f'.repeat(64), mime: 'image/png', groesse: 10 },
        },
        red,
        null,
      ),
    );
    const mitBild: SeiteEingabe = {
      name: 'Mit Bild',
      raster: 'vollbild',
      dauer_s: 10,
      zonen: [{ art: 'medium', medium: m.id }],
    };
    await expect(inB((c) => createSeite(c, bereichB, mitBild, red, null))).rejects.toThrow(
      InhaltFehler,
    );
    const s = await inA((c) => createSeite(c, bereichA, mitBild, red, null));
    await expect(inA((c) => deleteMedium(c, m.id, red, null))).rejects.toThrow(/Seite/);
    await inA((c) => deleteSeite(c, s.id, red, null));
    await inA((c) => deleteMedium(c, m.id, red, null));
  });

  it('in Playlists nur desselben Bereichs; gelöscht nur, wenn in keiner Playlist', async () => {
    const s = await inA((c) => createSeite(c, bereichA, text('Für Playlist'), red, null));
    const pa = await inA((c) =>
      createPlaylist(c, { bereichId: bereichA, name: 'Liste A', ausrichtung: 'beides' }, red, null),
    );
    const pb = await inB((c) =>
      createPlaylist(c, { bereichId: bereichB, name: 'Liste B', ausrichtung: 'beides' }, red, null),
    );
    // someone with both areas still cannot mix them
    await expect(
      withContext(db.appPool, ctx([bereichA, bereichB]), (c) =>
        addSeite(c, pb.id, s.id, red, null),
      ),
    ).rejects.toThrow(/anderen Bereich/);
    await inA((c) => addSeite(c, pa.id, s.id, red, null));
    const p = await inA((c) => getPlaylist(c, pa.id));
    expect(p!.folienliste.map((f) => [f.art, f.seite, f.dauer_ms ?? null])).toEqual([
      ['seite', 'Für Playlist', 12_000],
    ]);
    expect(p!.dauer_ms).toBe(12_000);
    expect((await inA((c) => getSeite(c, s.id)))!.playlists.map((x) => x.name)).toEqual([
      'Liste A',
    ]);
    await expect(inA((c) => deleteSeite(c, s.id, red, null))).rejects.toThrow(/Liste A/);
  });
});
