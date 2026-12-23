// Agent packages (migration 0074, spec 6.6): same version as an image, own release and state,
// in the manifest only for devices whose image knows them.
import { execFileSync } from 'node:child_process';
import { createHash, randomUUID } from 'node:crypto';
import { copyFile, mkdir, mkdtemp, readFile, rm, stat, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { gzipSync } from 'node:zlib';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createIntermediate, createRoot, issueManifestCert } from '../../src/lib/server/ca/ca.ts';
import { withContext } from '../../src/lib/server/db/context.ts';
import { listFlotte } from '../../src/lib/server/flotte.ts';
import { manifesteBauen } from '../../src/lib/server/manifest/bauen.ts';
import { signiererAus, type Signierer } from '../../src/lib/server/manifest/signatur.ts';
import { dateiPfad } from '../../src/lib/server/medien/ablage.ts';
import { updateSignieren } from '../../src/lib/server/update/paket.ts';
import { updatePruefen } from '../../src/lib/server/update/pruefen.ts';
import {
  freigabeSetzen,
  pruefungAnlegen,
  updateErneutSenden,
  updateJetztSenden,
  updateLoeschen,
  updatesSeite,
} from '../../src/lib/server/update/seite.ts';
import { uebersicht } from '../../src/lib/server/update/verwalten.ts';
import { createTestDb, type TestDb } from './setup.ts';

const it_ = { id: '00000000-0000-4000-8000-000000000003', anzeigename: '[Name IT]' };
const sha = (b: Buffer) => createHash('sha256').update(b).digest('hex');
let db: TestDb;
let medien: string;
let signierer: Signierer;
let bereich: string;
let bildschirm: string;
let player: string;
let paketSha: string;
const alsIt = <T>(fn: Parameters<typeof withContext<T>>[2]) =>
  withContext(db.appPool, { bereiche: [bereich], voll: true, standorte: [] }, fn);

/** Uploads an agent package like the admin page and lets the worker check it. */
async function hochladen(version: string) {
  const o = await mkdtemp(join(tmpdir(), 'agent-paket-'));
  await mkdir(join(o, 'player'));
  await writeFile(join(o, 'infobildschirme-agent'), `agent ${version}`);
  await writeFile(join(o, 'player', 'index.html'), '<!doctype html>');
  // Fixed time: the same version packed twice must keep its checksum.
  const inhalt = ['infobildschirme-agent', 'player'];
  const archiv = gzipSync(
    execFileSync('tar', ['--format=ustar', '--mtime=@0', '-C', o, '-cf', '-', ...inhalt]),
  );
  paketSha = sha(archiv);
  await writeFile(join(o, 'agent.tar.gz'), archiv);
  await writeFile(
    join(o, 'inhalt.json'),
    JSON.stringify({
      art: 'infobildschirme-agent-update',
      version,
      basis: 1,
      paket: { datei: 'agent.tar.gz', sha256: paketSha, groesse: archiv.length },
    }),
  );
  const tar = join(o, 'paket.tar');
  execFileSync('tar', ['-C', o, '-cf', tar, 'inhalt.json', 'agent.tar.gz']);
  const datei = `${randomUUID()}.part`;
  await mkdir(join(medien, 'eingang'), { recursive: true });
  await copyFile(tar, join(medien, 'eingang', datei));
  await alsIt((c) =>
    pruefungAnlegen(
      c,
      { datei, dateiname: 'paket.tar', groesse: 1, sha256: 'e'.repeat(64) },
      it_,
      null,
    ),
  );
  const { rows } = await db.owner.query<{ id: string }>(
    'SELECT id FROM update_pruefungen WHERE datei = $1',
    [datei],
  );
  await updatePruefen(db.jobsPool, medien, rows[0]!.id, signierer);
  const p = await db.owner.query<{ status: string; art: string; meldung: string | null }>(
    'SELECT status, art, meldung FROM update_pruefungen WHERE id = $1',
    [rows[0]!.id],
  );
  await rm(o, { recursive: true, force: true });
  return p.rows[0]!;
}

async function manifest(): Promise<{ agent_update?: { inhalt: string } }> {
  await manifesteBauen(db.jobsPool, signierer);
  const { rows } = await db.owner.query<{ inhalt: string }>(
    'SELECT inhalt FROM manifeste WHERE bildschirm_id = $1',
    [bildschirm],
  );
  return JSON.parse(rows[0]!.inhalt);
}

const hallo = (agent: string, image: string) =>
  db.gatewayPool.query('SELECT gateway_hallo($1, $2, $3, NULL)', [
    player,
    `infobildschirme-agent/${agent}`,
    `debian-13-${image}`,
  ]);
const melden = (version: string, zustand: string, art = 'agent') =>
  db.gatewayPool.query('SELECT gateway_update_stand($1, $2, $3, NULL, NULL, NULL, $4)', [
    player,
    version,
    zustand,
    art,
  ]);
const freigeben = (version: string, ring: 0 | 1 | 2 | null) =>
  alsIt((c) => freigabeSetzen(c, version, ring, it_, null, 'agent'));
const seite = () => alsIt((c) => updatesSeite(c));

beforeAll(async () => {
  db = await createTestDb();
  medien = await mkdtemp(join(tmpdir(), 'agent-medien-'));
  const wurzel = await createRoot('Test Wurzel');
  const zwischen = await createIntermediate(wurzel, 'Test Zwischen');
  const m = await issueManifestCert(zwischen);
  signierer = signiererAus(m.keyPem, m.certPem + zwischen.certPem);
  bereich = (
    await db.owner.query<{ id: string }>("SELECT id FROM bereiche WHERE kuerzel = 'oeffentlich'")
  ).rows[0]!.id;
  const g = await db.owner.query<{ id: string }>(
    "INSERT INTO gruppen (bereich_id, name) VALUES ($1, 'Foyer') RETURNING id",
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
  player = (
    await db.owner.query<{ id: string }>(
      `INSERT INTO player (bildschirm_id, geraetekennung, zertifikat_seriennummer,
                           zertifikat_fingerabdruck, zertifikat_gueltig_bis)
       VALUES ($1, $2, 'ab12', $3, now() + interval '1 year') RETURNING id`,
      [bildschirm, 'a'.repeat(64), Buffer.alloc(32, 1)],
    )
  ).rows[0]!.id;
  // An image of the same version, not released.
  await db.owner.query(
    `INSERT INTO image_updates (version, umschlag) VALUES ('0.136.0', '{"inhalt":"{}"}')`,
  );
});

afterAll(async () => {
  await db?.drop();
  await rm(medien, { recursive: true, force: true });
});

describe('Agent-Pakete', () => {
  it('Upload: geprüft und signiert, neben dem Image derselben Version', async () => {
    expect(await hochladen('0.136.0')).toEqual({ status: 'ok', art: 'agent', meldung: null });
    expect(sha(await readFile(dateiPfad(medien, paketSha)))).toBe(paketSha);
    const s = await seite();
    expect(s.updates.map((u) => [u.art, u.version, u.ring])).toEqual([
      ['image', '0.136.0', null],
      ['agent', '0.136.0', null],
    ]);
    // both wait for their first release (0.137.0)
    expect(s.updates.map((u) => u.neu)).toEqual([true, true]);
    expect(await hochladen('0.136.0')).toMatchObject({
      status: 'fehler',
      meldung: 'Agent-Update 0.136.0 gibt es schon',
    });
  });

  it('Manifest nennt es erst, wenn das Image es kennt', async () => {
    await freigeben('0.136.0', 2);
    expect((await manifest()).agent_update).toBeUndefined();
    await hallo('0.134.2', '0.134.2');
    expect((await manifest()).agent_update).toBeUndefined();
    expect((await seite()).bildschirme[0]!.agent.ziel).toBeNull();
    await hallo('0.135.0', '0.135.0');
    const u = (await manifest()).agent_update!;
    expect(JSON.parse(u.inhalt)).toMatchObject({ version: '0.136.0', basis: 1 });
    // released for the image too: the agent comes with it
    await db.owner.query("UPDATE image_updates SET ring = 2 WHERE art = 'image'");
    await db.owner.query("UPDATE image_updates SET umschlag = $1 WHERE art = 'image'", [
      updateSignieren('{"version":"0.136.0"}', signierer),
    ]);
    expect((await manifest()).agent_update).toBeUndefined();
    await db.owner.query("UPDATE image_updates SET ring = NULL WHERE art = 'image'");
    expect((await manifest()).agent_update).toBeDefined();
  });

  it('meldet neue Images zum Neubau der Manifeste, dieselbe Meldung nicht', async () => {
    const c = await db.owner.connect();
    let n = 0;
    try {
      const { rows } = await c.query<{ def: string }>(
        "SELECT pg_get_functiondef('inhalte_melden'::regproc) AS def",
      );
      const kanal = /pg_notify\('([^']+)'/.exec(rows[0]!.def)![1]!;
      await c.query(`LISTEN ${kanal}`);
      c.on('notification', () => (n += 1));
      await hallo('0.135.0', '0.135.0');
      await c.query('SELECT 1');
      expect(n).toBe(0);
      await hallo('0.135.1', '0.135.1');
      for (let i = 0; i < 40 && n === 0; i++) {
        await new Promise((r) => setTimeout(r, 25));
        await c.query('SELECT 1');
      }
      expect(n).toBe(1);
    } finally {
      c.release(true);
    }
  });

  it('der Player darf genau die Datei aus seinem Manifest laden', async () => {
    const datei = (s: string) =>
      db.gatewayPool.query<{ groesse: string }>(
        'SELECT groesse::text FROM gateway_update_datei($1, $2)',
        [player, s],
      );
    const { size } = await stat(dateiPfad(medien, paketSha));
    expect((await datei(paketSha)).rows).toEqual([{ groesse: String(size) }]);
    expect((await datei('f'.repeat(64))).rows).toEqual([]);
  });

  it('eigener Stand neben dem Image; ohne Meldung wartet das Paket und lässt sich einspielen', async () => {
    await melden('0.135.1', 'aktuell', 'image');
    let b = (await seite()).bildschirme[0]!;
    expect(b).toMatchObject({ player_version: '0.135.1', zustand: 'aktuell', jetzt: null });
    expect(b.agent).toMatchObject({ ziel: '0.136.0', zustand: 'wartet', jetzt: '0.136.0' });
    expect(await alsIt((c) => updateJetztSenden(c, bildschirm, it_, null))).toEqual({
      version: '0.136.0',
      name: 'Foyer',
      paket: 'agent',
    });
    await melden('0.136.0', 'fehler');
    b = (await seite()).bildschirme[0]!;
    expect(b.zustand).toBe('aktuell');
    expect(b.agent).toMatchObject({ zustand: 'fehler', erneut: '0.136.0' });
    expect((await alsIt((c) => listFlotte(c)))[0]!.hinweise).toContain(
      'Agent-Update 0.136.0 fehlgeschlagen',
    );
    expect(await alsIt((c) => updateErneutSenden(c, bildschirm, it_, null))).toMatchObject({
      paket: 'agent',
    });
  });

  it('läuft das Paket, bleibt das Image seine eigene Version; löschen erst danach', async () => {
    await hallo('0.136.0', '0.135.1');
    // runs, but the health check is still open: not current, cannot be deleted
    await melden('0.136.0', 'einspielen');
    const p = await seite();
    expect(p.bildschirme[0]!.agent.zustand).toBe('pruefung');
    expect(p.updates.find((u) => u.art === 'agent')).toMatchObject({
      staende: { pruefung: 1 },
      loeschbar: false,
    });
    await melden('0.136.0', 'aktuell');
    const s = await seite();
    expect(s.bildschirme[0]).toMatchObject({ player_version: '0.135.1', ziel: null });
    expect(s.bildschirme[0]!.agent).toMatchObject({ player_version: '0.136.0', jetzt: null });
    // counts for the package, not for the image of the same version
    expect(s.updates.map((u) => [u.art, u.staende])).toEqual([
      ['image', {}],
      ['agent', { aktuell: 1 }],
    ]);
    expect((await uebersicht(db.owner)).bildschirme[0]).toMatchObject({
      update_version: '0.135.1',
      agent_update_version: '0.136.0',
      agent_zustand: 'aktuell',
    });
    await freigeben('0.136.0', null);
    const weg = () => alsIt((c) => updateLoeschen(c, '0.136.0', it_, null, 'agent'));
    await expect(weg()).rejects.toThrow('läuft auf einem Bildschirm');
    await hallo('0.137.0', '0.137.0');
    await db.owner.query("DELETE FROM player_update_stand WHERE art = 'agent'");
    // withdrawn and on no screen any more: still not offered as new (0.137.0)
    expect((await seite()).updates.map((u) => [u.art, u.neu])).toEqual([
      ['image', true],
      ['agent', false],
    ]);
    expect(await weg()).toEqual([paketSha]);
    const { rows } = await db.owner.query('SELECT art FROM image_updates');
    expect(rows).toEqual([{ art: 'image' }]);
  });
});
