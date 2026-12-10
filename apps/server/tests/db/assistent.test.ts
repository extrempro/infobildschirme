// Playlist assistant (spec 7.2): copy of a playlist, one entry for several groups.
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { withContext, type DbContext } from '../../src/lib/server/db/context.ts';
import {
  addFolie,
  createEintraege,
  createMedium,
  createPlaylist,
  getPlaylist,
  removeFolie,
} from '../../src/lib/server/inhalte.ts';
import { playlistManifest } from '../../src/lib/server/vorschau.ts';
import { createTestDb, type TestDb } from './setup.ts';

const red = { id: '00000000-0000-4000-8000-000000000002', anzeigename: '[Name Redaktion]' };
let db: TestDb;
let bereichA: string;
let bereichB: string;
let gruppen: string[];
const ctx = (bereiche: string[]): DbContext => ({ bereiche, voll: false, standorte: [] });
const inA = <T>(fn: Parameters<typeof withContext<T>>[2]) =>
  withContext(db.appPool, ctx([bereichA]), fn);

beforeAll(async () => {
  db = await createTestDb();
  const { rows } = await db.owner.query<{ id: string; kuerzel: string }>(
    "SELECT id, kuerzel FROM bereiche WHERE kuerzel IN ('oeffentlich', 'intern')",
  );
  bereichA = rows.find((r) => r.kuerzel === 'oeffentlich')!.id;
  bereichB = rows.find((r) => r.kuerzel === 'intern')!.id;
  const g = await db.owner.query<{ id: string }>(
    `INSERT INTO gruppen (bereich_id, name) VALUES ($1, 'Foyer'), ($1, 'Kasse') RETURNING id`,
    [bereichA],
  );
  gruppen = g.rows.map((r) => r.id);
});

afterAll(async () => {
  await db?.drop();
});

describe('Playlist-Assistent', () => {
  it('kopiert die Folien einer Playlist; Änderungen betreffen nur die Kopie', async () => {
    const m = await inA((c) =>
      createMedium(
        c,
        {
          bereichId: bereichA,
          name: 'Motiv',
          art: 'bild',
          datei: { sha256: 'a'.repeat(64), mime: 'image/png', groesse: 10 },
        },
        red,
        null,
      ),
    );
    const quelle = await inA((c) =>
      createPlaylist(c, { bereichId: bereichA, name: 'Vorlage', ausrichtung: 'beides' }, red, null),
    );
    await inA((c) => addFolie(c, quelle.id, m.id, red, null));
    await inA((c) => addFolie(c, quelle.id, m.id, red, null));
    const kopie = await inA((c) =>
      createPlaylist(
        c,
        { bereichId: bereichA, name: 'Kopie', ausrichtung: 'quer', kopieVon: quelle.id },
        red,
        null,
      ),
    );
    const k = await inA((c) => getPlaylist(c, kopie.id));
    expect(k?.folienliste).toHaveLength(2);
    await inA((c) => removeFolie(c, kopie.id, k!.folienliste[0]!.id, red, null));
    expect((await inA((c) => getPlaylist(c, quelle.id)))?.folienliste).toHaveLength(2);
    // Another area's playlist cannot be copied.
    const fremd = await withContext(db.appPool, ctx([bereichB]), (c) =>
      createPlaylist(c, { bereichId: bereichB, name: 'Fremd', ausrichtung: 'beides' }, red, null),
    );
    await expect(
      inA((c) =>
        createPlaylist(
          c,
          { bereichId: bereichA, name: 'X', ausrichtung: 'beides', kopieVon: fremd.id },
          red,
          null,
        ),
      ),
    ).rejects.toThrow();
  });

  it('weist mehrere Gruppen auf einmal zu – alles oder nichts', async () => {
    const p = await inA((c) =>
      createPlaylist(c, { bereichId: bereichA, name: 'Abend', ausrichtung: 'beides' }, red, null),
    );
    const r = await inA((c) =>
      createEintraege(
        c,
        gruppen,
        { playlistId: p.id, art: 'fest', tage: [1, 2, 3, 4, 5], von: '08:00', bis: '18:00' },
        red,
        null,
      ),
    );
    expect(r.anzahl).toBe(2);
    // Overlap in the second group: nothing is saved, not even for the first.
    const neu = await db.owner.query<{ id: string }>(
      `INSERT INTO gruppen (bereich_id, name) VALUES ($1, 'Neu') RETURNING id`,
      [bereichA],
    );
    await expect(
      inA((c) =>
        createEintraege(
          c,
          [neu.rows[0]!.id, gruppen[0]!],
          { playlistId: p.id, art: 'fest', tage: [1], von: '09:00', bis: '10:00' },
          red,
          null,
        ),
      ),
    ).rejects.toThrow(/Gruppe „Foyer“: Überschneidet sich .* Es wurde nichts gespeichert\./);
    const anzahl = await db.owner.query<{ n: number }>(
      'SELECT count(*)::int AS n FROM zeitplan_eintraege WHERE gruppe_id = $1',
      [neu.rows[0]!.id],
    );
    expect(anzahl.rows[0]!.n).toBe(0);
    const detail = await inA((c) => getPlaylist(c, p.id));
    expect(detail?.eintraege.map((e) => [e.gruppe, e.art, e.tage])).toEqual([
      ['Foyer', 'fest', [1, 2, 3, 4, 5]],
      ['Kasse', 'fest', [1, 2, 3, 4, 5]],
    ]);
  });

  it('Vorschau: Manifest spielt nur diese Playlist, ganztägig; fremde Playlists nicht', async () => {
    const p = await inA((c) =>
      createPlaylist(
        c,
        { bereichId: bereichA, name: 'Vorschau', ausrichtung: 'beides' },
        red,
        null,
      ),
    );
    const m = await inA((c) => playlistManifest(c, p.id, 'hoch'));
    expect(m?.zeitplan).toEqual([
      expect.objectContaining({ playlist_id: p.id, von: '00:00', bis: '24:00' }),
    ]);
    expect(m?.playlists.map((x) => x.id)).toEqual([p.id]);
    expect(m?.abschaltzeit).toBeNull();
    expect(
      await withContext(db.appPool, ctx([bereichB]), (c) => playlistManifest(c, p.id, 'quer')),
    ).toBeNull();
  });
});
