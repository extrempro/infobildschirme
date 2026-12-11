// Older players and new slides (spec 6.6): the worker stores what a player leaves out; fleet
// and playlist page show it.
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createIntermediate, createRoot, issueManifestCert } from '../../src/lib/server/ca/ca.ts';
import { withContext, type DbContext } from '../../src/lib/server/db/context.ts';
import { listFlotte, playlistVersionHinweise } from '../../src/lib/server/flotte.ts';
import { addVorlage, createEintraege, createPlaylist } from '../../src/lib/server/inhalte.ts';
import { manifesteBauen } from '../../src/lib/server/manifest/bauen.ts';
import { signiererAus, type Signierer } from '../../src/lib/server/manifest/signatur.ts';
import { createTestDb, type TestDb } from './setup.ts';

const red = { id: '00000000-0000-4000-8000-000000000002', anzeigename: '[Name Redaktion]' };
let db: TestDb;
let bereich: string;
let bildschirm: string;
let playlist: string;
let signierer: Signierer;
const inB = <T>(fn: Parameters<typeof withContext<T>>[2]) =>
  withContext(db.appPool, { bereiche: [bereich], voll: false, standorte: [] } as DbContext, fn);
const hinweis = async () =>
  (
    await db.owner.query<{ version_hinweis: Record<string, unknown> | null }>(
      'SELECT version_hinweis FROM manifeste WHERE bildschirm_id = $1',
      [bildschirm],
    )
  ).rows[0]!.version_hinweis;

beforeAll(async () => {
  db = await createTestDb();
  const wurzel = await createRoot('Test Wurzel');
  const zwischen = await createIntermediate(wurzel, 'Test Zwischen');
  const m = await issueManifestCert(zwischen);
  signierer = signiererAus(m.keyPem, m.certPem + zwischen.certPem);
  bereich = (
    await db.owner.query<{ id: string }>("SELECT id FROM bereiche WHERE kuerzel = 'oeffentlich'")
  ).rows[0]!.id;
  const g = await db.owner.query<{ id: string }>(
    "INSERT INTO gruppen (bereich_id, name) VALUES ($1, 'Gruppe A') RETURNING id",
    [bereich],
  );
  const s = await db.owner.query<{ id: string }>(
    "INSERT INTO standorte (kuerzel, name) VALUES ('standort-a', 'Standort A') RETURNING id",
  );
  bildschirm = (
    await db.owner.query<{ id: string }>(
      `INSERT INTO bildschirme (bereich_id, gruppe_id, standort_id, name, ausrichtung, aufloesung)
       VALUES ($1, $2, $3, 'Foyer', 'quer', '1920x1080') RETURNING id`,
      [bereich, g.rows[0]!.id, s.rows[0]!.id],
    )
  ).rows[0]!.id;
  await db.owner.query(
    `INSERT INTO player (bildschirm_id, geraetekennung, zertifikat_seriennummer, zertifikat_fingerabdruck,
                         zertifikat_gueltig_bis, version)
     VALUES ($1, $2, 'ab12', $3, now() + interval '1 year', 'infobildschirme-agent/0.39.0')`,
    [bildschirm, 'a'.repeat(64), Buffer.alloc(32, 1)],
  );
  playlist = (
    await inB((c) =>
      createPlaylist(c, { bereichId: bereich, name: 'Monat', ausrichtung: 'beides' }, red, null),
    )
  ).id;
  await inB((c) => addVorlage(c, playlist, { vorlage: 'monat', leer: 'ueberspringen' }, red, null));
  await inB((c) =>
    createEintraege(
      c,
      [g.rows[0]!.id],
      {
        playlistId: playlist,
        art: 'fest',
        tage: [1, 2, 3, 4, 5, 6, 7],
        von: '00:00',
        bis: '23:59',
      },
      red,
      null,
    ),
  );
});

afterAll(async () => {
  await db?.drop();
});

describe('Hinweis für ältere Player', () => {
  it('speichert, was ein 0.39-Player auslässt, ohne neues Manifest zu melden', async () => {
    await manifesteBauen(db.jobsPool, signierer);
    expect(await hinweis()).toMatchObject({
      ab: '0.40.0',
      folien: 1,
      leer: true,
      playlists: { [playlist]: 1 },
    });
    const zeile = (await inB((c) => listFlotte(c))).find((z) => z.id === bildschirm)!;
    expect(zeile.hinweise).toContain('Zeigt nur den Rückfall: Inhalte brauchen Player ab 0.40.0');
    const texte = await inB((c) => playlistVersionHinweise(c, playlist));
    expect(texte).toHaveLength(1);
    expect(texte[0]).toMatch(
      /Foyer zeigt 1 Folie dieser Playlist nicht: braucht Player ab 0\.40\.0$/,
    );
  });

  it('verschwindet nach dem Update des Players', async () => {
    await db.owner.query(
      "UPDATE player SET version = 'infobildschirme-agent/0.41.0' WHERE bildschirm_id = $1",
      [bildschirm],
    );
    await manifesteBauen(db.jobsPool, signierer);
    expect(await hinweis()).toBeNull();
    expect(await inB((c) => playlistVersionHinweise(c, playlist))).toEqual([]);
  });

  it('andere Bereiche sehen den Hinweis nicht', async () => {
    const intern = (
      await db.owner.query<{ id: string }>("SELECT id FROM bereiche WHERE kuerzel = 'intern'")
    ).rows[0]!.id;
    await db.owner.query(
      "UPDATE player SET version = 'infobildschirme-agent/0.39.0' WHERE bildschirm_id = $1",
      [bildschirm],
    );
    await manifesteBauen(db.jobsPool, signierer);
    const fremd = await withContext(
      db.appPool,
      { bereiche: [intern], voll: false, standorte: [] } as DbContext,
      (c) => playlistVersionHinweise(c, playlist),
    );
    expect(fremd).toEqual([]);
  });
});
