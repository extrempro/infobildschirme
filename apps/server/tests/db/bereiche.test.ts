// Areas managed by the IT and sharing screens (migration 0040): only full view writes areas,
// archived areas vanish from rights, functions switched off are left out of the manifest,
// a guest area runs its playlist on another area's screen.
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { loadBereiche } from '../../src/lib/server/auth/access.ts';
import {
  archivieren,
  BereichFehler,
  createBereich,
  getBereich,
  inBenutzung,
  listBereiche,
  loeschen,
  reaktivieren,
  updateBereich,
} from '../../src/lib/server/bereiche.ts';
import { withContext } from '../../src/lib/server/db/context.ts';
import { bestandLaden, manifestFuer } from '../../src/lib/server/manifest/bauen.ts';
import {
  addMitnutzung,
  listMitnutzung,
  mitnutzungDerPlaylist,
  MitnutzungFehler,
  moeglicheGaeste,
  removeMitnutzung,
} from '../../src/lib/server/mitnutzung.ts';
import { uebersichtLaden } from '../../src/lib/server/uebersicht.ts';
import { createTestDb, type TestDb } from './setup.ts';

const it_ = { id: '00000000-0000-4000-8000-000000000009', anzeigename: '[Name IT]' };
let db: TestDb;
let oe: string;
let intern: string;
let bildschirm: string;
let gruppe: string;
let eigene: string;
let gastPlaylist: string;
const alle = async () => (await loadBereiche(db.appPool)).map((b) => b.id);
const voll = async <T>(fn: Parameters<typeof withContext<T>>[2]) =>
  withContext(db.appPool, { bereiche: await alle(), voll: true, standorte: [] }, fn);
const nur = <T>(bereich: string, fn: Parameters<typeof withContext<T>>[2]) =>
  withContext(db.appPool, { bereiche: [bereich], voll: false, standorte: [] }, fn);

async function playlistMitBild(bereich: string, name: string, nr: number): Promise<string> {
  const sha = String(nr).padStart(64, '0');
  await db.owner.query(
    `INSERT INTO dateien (sha256, mime, groesse) VALUES ($1, 'image/webp', 100) ON CONFLICT DO NOTHING`,
    [sha],
  );
  const m = await db.owner.query<{ id: string }>(
    `INSERT INTO medien (bereich_id, name, art, original, status)
     VALUES ($1, $2, 'bild', $3, 'fertig') RETURNING id`,
    [bereich, `Medium ${nr}`, sha],
  );
  await db.owner.query(
    `INSERT INTO medien_varianten (medium_id, art, sha256) VALUES ($1, 'quer', $2)`,
    [m.rows[0]!.id, sha],
  );
  const f = await db.owner.query<{ id: string }>(
    `INSERT INTO folien (bereich_id, art, medium_id, dauer_ms) VALUES ($1, 'bild', $2, 10000)
     RETURNING id`,
    [bereich, m.rows[0]!.id],
  );
  const p = await db.owner.query<{ id: string }>(
    `INSERT INTO playlists (bereich_id, name, ausrichtung) VALUES ($1, $2, 'beides') RETURNING id`,
    [bereich, name],
  );
  await db.owner.query(
    'INSERT INTO playlist_folien (bereich_id, playlist_id, folie_id, position) VALUES ($1, $2, $3, 0)',
    [bereich, p.rows[0]!.id, f.rows[0]!.id],
  );
  return p.rows[0]!.id;
}

beforeAll(async () => {
  db = await createTestDb();
  const r = await db.owner.query<{ id: string; kuerzel: string }>(
    "SELECT id, kuerzel FROM bereiche WHERE kuerzel IN ('oeffentlich', 'intern')",
  );
  oe = r.rows.find((x) => x.kuerzel === 'oeffentlich')!.id;
  intern = r.rows.find((x) => x.kuerzel === 'intern')!.id;
  const s = await db.owner.query<{ id: string }>(
    "INSERT INTO standorte (kuerzel, name) VALUES ('standort-a', 'Standort A') RETURNING id",
  );
  gruppe = (
    await db.owner.query<{ id: string }>(
      "INSERT INTO gruppen (bereich_id, name) VALUES ($1, 'Foyer') RETURNING id",
      [oe],
    )
  ).rows[0]!.id;
  bildschirm = (
    await db.owner.query<{ id: string }>(
      `INSERT INTO bildschirme (bereich_id, gruppe_id, standort_id, name, ausrichtung)
       VALUES ($1, $2, $3, 'Treppe 1', 'quer') RETURNING id`,
      [oe, gruppe, s.rows[0]!.id],
    )
  ).rows[0]!.id;
  eigene = await playlistMitBild(oe, 'Eigene', 1);
  gastPlaylist = await playlistMitBild(intern, 'Hausinfo', 2);
  await db.owner.query(
    `INSERT INTO zeitplan_eintraege (bereich_id, gruppe_id, playlist_id, art, modus, tage, von, bis)
     VALUES ($1, $2, $3, 'standard', 'fest', '{1,2,3,4,5,6,7}', '00:00', '23:59')`,
    [oe, gruppe, eigene],
  );
});

afterAll(async () => {
  await db?.drop();
});

describe('Bereiche', () => {
  it('nur die IT legt an; bestehende behalten ihre Funktionen', async () => {
    const liste = await voll((c) => listBereiche(c));
    expect(liste.find((b) => b.id === oe)?.funktionen).toEqual([
      'seiten',
      'wegweiser',
      'fokus',
      'auswahl',
      'monat',
      'kampagnen',
      'hinweise',
    ]);
    expect(liste.find((b) => b.id === intern)?.funktionen).not.toContain('kampagnen');
    await expect(
      nur(oe, (c) =>
        c.query("INSERT INTO bereiche (kuerzel, name) VALUES ('frech', 'Frech') RETURNING id"),
      ),
    ).rejects.toThrow();
    const id = await voll((c) =>
      createBereich(
        c,
        { kuerzel: 'bereich-d', name: 'Bereich D', beschreibung: null, funktionen: ['wegweiser'] },
        it_,
        null,
      ),
    );
    await expect(
      voll((c) =>
        createBereich(
          c,
          { kuerzel: 'bereich-d', name: 'Anders', beschreibung: null, funktionen: [] },
          it_,
          null,
        ),
      ),
    ).rejects.toThrow(/Kürzel/);
    expect((await loadBereiche(db.appPool)).find((b) => b.id === id)?.funktionen).toEqual([
      'wegweiser',
    ]);
    // overview (IT): the new area has no SSO group yet
    const hinweise = async () =>
      (await voll((c) => uebersichtLaden(c, { it: true }))).aufmerksamkeit
        .filter((x) => x.art === 'bereich')
        .map((x) => x.titel);
    expect(await hinweise()).toContain('Bereich D');
    await db.owner.query(
      "INSERT INTO sso_gruppen (gruppe, rolle, bereich_id) VALUES ('grp-d', 'redaktion', $1)",
      [id],
    );
    expect(await hinweise()).not.toContain('Bereich D');
    await voll((c) =>
      updateBereich(
        c,
        id,
        { name: 'Bereich D2', beschreibung: 'Vorderhaus', funktionen: ['seiten', 'wegweiser'] },
        it_,
        null,
      ),
    );
    expect((await voll((c) => getBereich(c, id)))?.name).toBe('Bereich D2');
    // archived: gone from rights, back again on reactivation
    await voll((c) => archivieren(c, id, it_, null));
    expect((await loadBereiche(db.appPool)).some((b) => b.id === id)).toBe(false);
    expect(
      (await voll((c) => listBereiche(c))).find((b) => b.id === id)?.archiviert_am,
    ).not.toBeNull();
    await voll((c) => reaktivieren(c, id, it_, null));
    expect((await loadBereiche(db.appPool)).some((b) => b.id === id)).toBe(true);
    // only archived areas can be deleted
    await expect(voll((c) => loeschen(c, id, it_, null))).rejects.toThrow(/zuerst/);
    await voll((c) => archivieren(c, id, it_, null));
    // never used: can be deleted
    await voll((c) => loeschen(c, id, it_, null));
    expect(await voll((c) => getBereich(c, id))).toBeNull();
    // used (screens, contents): neither archived nor deleted
    await expect(voll((c) => archivieren(c, oe, it_, null))).rejects.toThrow(/Bildschirm/);
    await expect(voll((c) => loeschen(c, oe, it_, null))).rejects.toBeInstanceOf(BereichFehler);
    // archived but used (contents, entries): stays
    await db.owner.query('UPDATE bereiche SET archiviert_am = now() WHERE id = $1', [intern]);
    await expect(voll((c) => loeschen(c, intern, it_, null))).rejects.toThrow(/schon benutzt/);
    await db.owner.query('UPDATE bereiche SET archiviert_am = NULL WHERE id = $1', [intern]);
    expect((await voll((c) => getBereich(c, oe)))?.name).toBeTruthy();
  });

  it('abgeschaltete Funktionen fehlen im Manifest, die Daten bleiben', async () => {
    const r = await voll((c) => inBenutzung(c, oe));
    expect(r.kampagnen).toBeNull();
    const vorher = await bestandLaden(db.jobsPool);
    expect(vorher.funktionen?.[oe]).toContain('kampagnen');
    await voll((c) =>
      updateBereich(c, oe, { name: 'Öffentlich', beschreibung: null, funktionen: [] }, it_, null),
    );
    const nachher = await bestandLaden(db.jobsPool);
    expect(nachher.funktionen?.[oe]).toEqual([]);
    await voll((c) =>
      updateBereich(
        c,
        oe,
        {
          name: 'Öffentlich',
          beschreibung: null,
          funktionen: ['seiten', 'wegweiser', 'kampagnen', 'fokus', 'auswahl', 'monat'],
        },
        it_,
        null,
      ),
    );
  });
});

describe('Mitnutzung', () => {
  it('ein anderer Bereich spielt seine Playlist mit', async () => {
    const gaeste = await voll((c) => moeglicheGaeste(c, bildschirm));
    expect(gaeste.map((g) => g.id)).not.toContain(oe);
    expect(gaeste.find((g) => g.id === intern)?.playlists.map((p) => p.name)).toEqual(['Hausinfo']);
    const eingabe = {
      bereich: intern,
      playlist: gastPlaylist,
      tage: [1, 2, 3, 4, 5],
      von: '08:00',
      bis: '24:00' as const,
      haeufigkeit: 3,
    };
    await expect(
      voll((c) =>
        addMitnutzung(c, bildschirm, { ...eingabe, bereich: oe, playlist: eigene }, it_, null),
      ),
    ).rejects.toBeInstanceOf(MitnutzungFehler);
    await expect(
      voll((c) => addMitnutzung(c, bildschirm, { ...eingabe, playlist: eigene }, it_, null)),
    ).rejects.toThrow(/gehört nicht/);
    // only the IT writes
    await expect(
      nur(intern, (c) => addMitnutzung(c, bildschirm, eingabe, it_, null)),
    ).rejects.toThrow();
    await voll((c) => addMitnutzung(c, bildschirm, eingabe, it_, null));
    await expect(voll((c) => addMitnutzung(c, bildschirm, eingabe, it_, null))).rejects.toThrow(
      /schon mit/,
    );
    const liste = await voll((c) => listMitnutzung(c, bildschirm));
    expect(liste).toMatchObject([{ bereich_id: intern, playlist: 'Hausinfo', bis: '24:00' }]);

    // the guest area sees where its playlist runs, the main area does not see the guest's entry
    expect(await nur(intern, (c) => mitnutzungDerPlaylist(c, gastPlaylist))).toMatchObject([
      { bildschirm: 'Treppe 1', von: '08:00', bis: '24:00', haeufigkeit: 3 },
    ]);
    expect(await nur(oe, (c) => mitnutzungDerPlaylist(c, gastPlaylist))).toEqual([]);

    const bestand = await bestandLaden(db.jobsPool);
    const fuer = (version: string) =>
      manifestFuer(
        { ...bestand.bildschirme.find((x) => x.id === bildschirm)!, player_version: version },
        bestand,
      );
    const m = fuer('infobildschirme-agent/0.61.0');
    expect(m.mitnutzung).toEqual([
      {
        id: liste[0]!.id,
        playlist: gastPlaylist,
        tage: [1, 2, 3, 4, 5],
        von: '08:00',
        bis: '24:00',
        haeufigkeit: 3,
      },
    ]);
    expect(m.playlists.map((p) => p.name).sort()).toEqual(['Eigene', 'Hausinfo']);
    expect(m.zeitplan.map((e) => e.playlist_id)).toEqual([eigene]);
    // older players: neither the window nor the guest playlist
    const alt = fuer('infobildschirme-agent/0.60.0');
    expect(alt.mitnutzung).toBeUndefined();
    expect(alt.playlists.map((p) => p.name)).toEqual(['Eigene']);

    // archived guest area: no longer runs (entry removed on archiving)
    await voll((c) => removeMitnutzung(c, bildschirm, liste[0]!.id, it_, null));
    expect(await voll((c) => listMitnutzung(c, bildschirm))).toEqual([]);
  });
});
