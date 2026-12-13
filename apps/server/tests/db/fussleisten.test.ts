// Foot strips (migration 0052): own collection per area with RLS, chosen by playlists of the
// same area, protected from deletion while used; copying a playlist keeps it, moving to
// another area drops it.
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { withContext, type DbContext } from '../../src/lib/server/db/context.ts';
import {
  copyFussleiste,
  createFussleiste,
  deleteFussleiste,
  getFussleiste,
  listFussleisten,
  setPlaylistFussleiste,
  updateFussleiste,
} from '../../src/lib/server/fussleisten.ts';
import { createPlaylist, getPlaylist, InhaltFehler } from '../../src/lib/server/inhalte.ts';
import { createTestDb, type TestDb } from './setup.ts';

const REST = { aufteilung: 'plaetze' as const, texte: [], takt_s: 10 as const, lauftext: false };

const red = { id: '00000000-0000-4000-8000-000000000002', anzeigename: '[Name Redaktion]' };
let db: TestDb;
let bereichA: string;
let bereichB: string;
const ctx = (bereiche: string[]): DbContext => ({ bereiche, voll: false, standorte: [] });
const inA = <T>(fn: Parameters<typeof withContext<T>>[2]) =>
  withContext(db.appPool, ctx([bereichA]), fn);
const inB = <T>(fn: Parameters<typeof withContext<T>>[2]) =>
  withContext(db.appPool, ctx([bereichB]), fn);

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

describe('Fußleisten', () => {
  it('sieht und ändert nur der eigene Bereich, Namen je Bereich eindeutig', async () => {
    const f = await inA((c) =>
      createFussleiste(
        c,
        bereichA,
        { name: 'Foyer', plaetze: ['logo', 'vorstellung', 'uhr'], ...REST },
        red,
        null,
      ),
    );
    await inB((c) =>
      createFussleiste(
        c,
        bereichB,
        { name: 'Foyer', plaetze: ['uhr', 'leer', 'leer'], ...REST },
        red,
        null,
      ),
    );
    expect((await inA((c) => listFussleisten(c))).map((x) => x.name)).toEqual(['Foyer']);
    expect(await inB((c) => getFussleiste(c, f.id))).toBeNull();
    await expect(
      inA((c) =>
        createFussleiste(
          c,
          bereichA,
          { name: 'foyer', plaetze: ['uhr', 'leer', 'leer'], ...REST },
          red,
          null,
        ),
      ),
    ).rejects.toThrow(InhaltFehler);
    await expect(
      inB((c) =>
        updateFussleiste(
          c,
          f.id,
          { name: 'Fremd', plaetze: ['uhr', 'leer', 'leer'], ...REST },
          red,
          null,
        ),
      ),
    ).rejects.toThrow(InhaltFehler);
    await expect(
      inB((c) =>
        createFussleiste(
          c,
          bereichA,
          { name: 'Fremd', plaetze: ['uhr', 'leer', 'leer'], ...REST },
          red,
          null,
        ),
      ),
    ).rejects.toThrow();
    await inA((c) =>
      updateFussleiste(
        c,
        f.id,
        { name: 'Foyer', plaetze: ['adresse', 'vorstellung', 'uhr'], ...REST },
        red,
        null,
      ),
    );
    expect((await inA((c) => getFussleiste(c, f.id)))!.plaetze).toEqual([
      'adresse',
      'vorstellung',
      'uhr',
    ]);
  });

  it('Playlist wählt eine Fußleiste ihres Bereichs; Löschen erst ohne Verwendung', async () => {
    const [f] = await inA((c) => listFussleisten(c));
    const fremd = (await inB((c) => listFussleisten(c)))[0]!;
    const p = await inA((c) =>
      createPlaylist(c, { bereichId: bereichA, name: 'Foyer', ausrichtung: 'beides' }, red, null),
    );
    await inA((c) => setPlaylistFussleiste(c, p.id, f!.id, red, null));
    expect((await inA((c) => getPlaylist(c, p.id)))!.fussleiste_id).toBe(f!.id);
    await expect(inA((c) => setPlaylistFussleiste(c, p.id, fremd.id, red, null))).rejects.toThrow(
      InhaltFehler,
    );
    expect((await inA((c) => getFussleiste(c, f!.id)))!.playlists.map((x) => x.name)).toEqual([
      'Foyer',
    ]);
    await expect(inA((c) => deleteFussleiste(c, f!.id, red, null))).rejects.toThrow(
      /läuft in „Foyer“/,
    );

    // a copy of the playlist keeps the foot strip
    const kopie = await inA((c) =>
      createPlaylist(
        c,
        { bereichId: bereichA, name: 'Foyer 2', ausrichtung: 'beides', kopieVon: p.id },
        red,
        null,
      ),
    );
    expect((await inA((c) => getPlaylist(c, kopie.id)))!.fussleiste_id).toBe(f!.id);

    // a copy of the foot strip, then deleting it
    const k = await inA((c) => copyFussleiste(c, f!.id, red, null));
    expect((await inA((c) => getFussleiste(c, k.id)))!.name).toBe('Foyer (Kopie)');
    await inA((c) => deleteFussleiste(c, k.id, red, null));
    expect(await inA((c) => getFussleiste(c, k.id))).toBeNull();

    await inA((c) => setPlaylistFussleiste(c, p.id, null, red, null));
    await inA((c) => setPlaylistFussleiste(c, kopie.id, null, red, null));
    await inA((c) => deleteFussleiste(c, f!.id, red, null));

    const audit = await db.owner.query<{ aktion: string }>(
      "SELECT aktion FROM audit_log WHERE aktion LIKE 'fussleiste_%' OR aktion LIKE '%_fussleiste%' ORDER BY id",
    );
    expect(audit.rows.map((r) => r.aktion)).toContain('fussleiste_geloescht');
  });

  it('Texte (0.89.0): gespeichert, und sie müssen in die Formate der Playlists passen', async () => {
    const mittel = 'Garderobe im Erdgeschoss, Einlass über den Seiteneingang';
    const texte = [{ text: mittel, symbol: 'garderobe' as const, wichtig: false, bis: null }];
    const f = await inA((c) =>
      createFussleiste(
        c,
        bereichA,
        { name: 'Mit Text', ...REST, plaetze: ['logo', 'text', 'uhr'], texte },
        red,
        null,
      ),
    );
    expect((await inA((c) => getFussleiste(c, f.id)))!.texte).toEqual(texte);
    const quer = await inA((c) =>
      createPlaylist(c, { bereichId: bereichA, name: 'Quer', ausrichtung: 'quer' }, red, null),
    );
    const hoch = await inA((c) =>
      createPlaylist(c, { bereichId: bereichA, name: 'Hoch', ausrichtung: 'hoch' }, red, null),
    );
    await inA((c) => setPlaylistFussleiste(c, quer.id, f.id, red, null));
    // too long for a portrait place
    await expect(inA((c) => setPlaylistFussleiste(c, hoch.id, f.id, red, null))).rejects.toThrow(
      /Text 1 der Fußleiste „Mit Text“: Zu lang fürs Hochformat/,
    );
    // the whole strip has room
    await inA((c) =>
      updateFussleiste(
        c,
        f.id,
        { name: 'Mit Text', ...REST, aufteilung: 'ganz', plaetze: ['logo', 'text', 'uhr'], texte },
        red,
        null,
      ),
    );
    await inA((c) => setPlaylistFussleiste(c, hoch.id, f.id, red, null));
    // now that a portrait playlist uses it, a place is too small again
    await expect(
      inA((c) =>
        updateFussleiste(
          c,
          f.id,
          { name: 'Mit Text', ...REST, plaetze: ['logo', 'text', 'uhr'], texte },
          red,
          null,
        ),
      ),
    ).rejects.toThrow(/Zu lang fürs Hochformat/);
  });
});
