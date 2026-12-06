// Acceptance of phase 4 (worker side): uploaded images and videos are converted, a playlist
// assigned to a group ends up in a signed manifest of the test screen that validates
// against the schema, and changes produce a new version.
import { spawnSync } from 'node:child_process';
import { mkdtemp, readFile, rm, stat } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { Readable } from 'node:stream';
import { manifestPruefen, umschlagSchema } from '@infobildschirme/manifest';
import sharp from 'sharp';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createIntermediate, createRoot, type PemPaar } from '../../src/lib/server/ca/ca.ts';
import {
  serverZertifikateErneuern,
  signiererLaden,
  standMelden,
} from '../../src/lib/server/ca/erneuerung.ts';
import { withContext, type DbContext } from '../../src/lib/server/db/context.ts';
import {
  addFolie,
  createEintrag,
  createMedium,
  createPlaylist,
  updateMedium,
} from '../../src/lib/server/inhalte.ts';
import {
  anmeldungAufraeumen,
  dateienAufraeumen,
  kopplungenAufraeumen,
  protokollBereinigen,
} from '../../src/lib/server/jobs/auftraege.ts';
import { bossEinrichten, dienstStarten, type Dienst } from '../../src/lib/server/jobs/dienst.ts';
import { dateiPfad, empfangen, uebernehmen } from '../../src/lib/server/medien/ablage.ts';
import { erkennen } from '../../src/lib/server/medien/erkennen.ts';
import { signaturPruefen, type Signierer } from '../../src/lib/server/manifest/signatur.ts';
import { createTestDb, type TestDb } from '../db/setup.ts';

const redaktion = { id: '00000000-0000-4000-8000-000000000002', anzeigename: '[Name Redaktion]' };

let db: TestDb;
let root: string;
let wurzel: PemPaar;
let zertifikate: string;
/** Pretended date for the certificate check (to test the renewal). */
let pruefJetzt: Date | undefined;
let dienst: Dienst;
let ctx: DbContext;
let bereichId: string;
let gruppeId: string;
let bildschirmId: string;

async function warten<T>(fn: () => Promise<T | null | undefined>, ms = 30_000): Promise<T> {
  const ende = Date.now() + ms;
  for (;;) {
    const r = await fn();
    if (r) return r;
    if (Date.now() > ende) throw new Error('Zeitüberschreitung');
    await new Promise((res) => setTimeout(res, 200));
  }
}

async function hochladen(inhalt: Buffer, name: string): Promise<string> {
  const e = await empfangen(root, Readable.from([inhalt]), () => 100 * 1024 * 1024);
  const art = erkennen(e.kopf);
  if (!art) throw new Error('nicht erkannt');
  await uebernehmen(root, e.pfad, e.sha256);
  const m = await withContext(db.appPool, ctx, (c) =>
    createMedium(
      c,
      {
        bereichId,
        name,
        art: art.art,
        datei: { sha256: e.sha256, mime: art.mime, groesse: e.groesse },
      },
      redaktion,
      null,
    ),
  );
  return m.id;
}

async function status(id: string, gewuenscht: string) {
  return warten(async () => {
    const r = await db.owner.query<{ status: string; fehler: string | null }>(
      'SELECT status, fehler FROM medien WHERE id = $1',
      [id],
    );
    return r.rows[0]?.status === gewuenscht ? r.rows[0] : null;
  });
}

async function varianten(id: string) {
  const r = await db.owner.query<{
    art: string;
    sha256: string;
    breite: number;
    hoehe: number;
    mime: string;
  }>(
    `SELECT v.art, v.sha256, d.breite, d.hoehe, d.mime FROM medien_varianten v
       JOIN dateien d ON d.sha256 = v.sha256 WHERE v.medium_id = $1 ORDER BY v.art`,
    [id],
  );
  return Object.fromEntries(r.rows.map((z) => [z.art, z]));
}

async function manifest() {
  const r = await db.owner.query<{
    version: string;
    inhalt: string;
    signatur: string;
    zertifikat: string;
    erstellt_am: Date;
  }>(
    'SELECT version, inhalt, signatur, zertifikat, erstellt_am FROM manifeste WHERE bildschirm_id = $1',
    [bildschirmId],
  );
  return r.rows[0] ?? null;
}

function ffprobe(pfad: string) {
  const r = spawnSync('ffprobe', ['-v', 'error', '-print_format', 'json', '-show_streams', pfad], {
    encoding: 'utf8',
  });
  return JSON.parse(r.stdout) as {
    streams: { codec_type: string; codec_name: string; width?: number; height?: number }[];
  };
}

beforeAll(async () => {
  db = await createTestDb();
  root = await mkdtemp(join(tmpdir(), 'signage-medien-'));
  wurzel = await createRoot('Test Wurzel-CA');
  const zwischen = await createIntermediate(wurzel, 'Test Zwischen-CA');
  zertifikate = await mkdtemp(join(tmpdir(), 'signage-zertifikate-'));
  // As in src/worker.ts: the worker issues the manifest certificate itself at start.
  let signierer: Signierer | null = null;
  const zertifikatePruefen = async (pool: import('pg').Pool) => {
    const stand = await serverZertifikateErneuern({
      pfad: zertifikate,
      zwischen,
      gatewayUrl: 'wss://localhost:8443/v1/verbinden',
      jetzt: pruefJetzt,
    });
    await standMelden(pool, stand, zwischen.certPem);
    if (signierer && !stand.some((x) => x.art === 'manifest' && x.erneuert)) return undefined;
    signierer = await signiererLaden(zertifikate, zwischen.certPem);
    return signierer;
  };

  const b = await db.owner.query<{ id: string }>(
    "SELECT id FROM bereiche WHERE kuerzel = 'oeffentlich'",
  );
  bereichId = b.rows[0]!.id;
  ctx = { bereiche: [bereichId], voll: false, standorte: [] };
  const s = await db.owner.query<{ id: string }>(
    "INSERT INTO standorte (kuerzel, name) VALUES ('standort-a', 'Standort A') RETURNING id",
  );
  const g = await db.owner.query<{ id: string }>(
    "INSERT INTO gruppen (bereich_id, name, abschalt_von, abschalt_bis) VALUES ($1, 'Foyer', '23:00', '06:00') RETURNING id",
    [bereichId],
  );
  gruppeId = g.rows[0]!.id;
  const bs = await db.owner.query<{ id: string }>(
    `INSERT INTO bildschirme (bereich_id, gruppe_id, standort_id, name, ausrichtung)
     VALUES ($1, $2, $3, 'Foyer links', 'quer') RETURNING id`,
    [bereichId, gruppeId, s.rows[0]!.id],
  );
  bildschirmId = bs.rows[0]!.id;

  await bossEinrichten(db.ownerUrl);
  dienst = await dienstStarten({
    jobsUrl: db.jobsUrl,
    medienRoot: root,
    signierer: null,
    zertifikatePruefen,
    log: () => undefined,
  });
}, 90_000);

afterAll(async () => {
  await dienst?.stop();
  await db?.drop();
  await rm(root, { recursive: true, force: true });
  await rm(zertifikate, { recursive: true, force: true });
});

describe('worker', () => {
  let bildId: string;
  let videoId: string;

  it('converts an image into landscape, portrait and preview', async () => {
    // Blue with a white square top left, so crops at different focal points differ.
    const streifen = await sharp({
      create: { width: 300, height: 300, channels: 3, background: { r: 255, g: 255, b: 255 } },
    })
      .png()
      .toBuffer();
    const png = await sharp({
      create: { width: 3000, height: 2000, channels: 3, background: { r: 30, g: 90, b: 200 } },
    })
      .composite([{ input: streifen, left: 0, top: 0 }])
      .png()
      .toBuffer();
    bildId = await hochladen(png, 'Plakat');
    await status(bildId, 'fertig');
    const v = await varianten(bildId);
    expect(v.quer).toMatchObject({ breite: 1920, hoehe: 1080, mime: 'image/webp' });
    expect(v.hoch).toMatchObject({ breite: 1080, hoehe: 1920, mime: 'image/webp' });
    expect(v.vorschau).toMatchObject({ breite: 480, hoehe: 320 });
    const meta = await sharp(dateiPfad(root, v.hoch!.sha256)).metadata();
    expect([meta.width, meta.height, meta.format]).toEqual([1080, 1920, 'webp']);
  });

  it('converts a video to H.264 without sound', async () => {
    const quelle = join(root, 'test.mov');
    const r = spawnSync('ffmpeg', [
      '-v',
      'error',
      '-f',
      'lavfi',
      '-i',
      'testsrc=size=640x360:rate=25:duration=2',
      '-f',
      'lavfi',
      '-i',
      'sine=frequency=440:duration=2',
      '-shortest',
      '-c:v',
      'mpeg4',
      '-c:a',
      'aac',
      '-f',
      'mp4',
      quelle,
    ]);
    expect(r.status).toBe(0);
    videoId = await hochladen(await readFile(quelle), 'Trailer');
    await status(videoId, 'fertig');
    const v = await varianten(videoId);
    expect(v.quer).toMatchObject({ breite: 640, hoehe: 360, mime: 'video/mp4' });
    expect(v.hoch).toBeUndefined();
    const streams = ffprobe(dateiPfad(root, v.quer!.sha256)).streams;
    expect(streams.map((s) => [s.codec_type, s.codec_name])).toEqual([['video', 'h264']]);
  });

  it('marks unreadable files with a message for the editors', async () => {
    const kaputt = Buffer.concat([Buffer.from([0xff, 0xd8, 0xff, 0xe0]), Buffer.alloc(200, 7)]);
    const id = await hochladen(kaputt, 'Kaputt');
    const s = await status(id, 'fehler');
    expect(s.fehler).toMatch(/lässt sich nicht lesen/);
  });

  it('builds a signed manifest that validates against the schema', async () => {
    await withContext(db.appPool, ctx, async (c) => {
      const p = await createPlaylist(
        c,
        { bereichId, name: 'Foyer', ausrichtung: 'beides' },
        redaktion,
        null,
      );
      await addFolie(c, p.id, bildId, redaktion, null);
      await addFolie(c, p.id, videoId, redaktion, null);
      const e = await createEintrag(
        c,
        { gruppeId, playlistId: p.id, von: '07:00', bis: '22:00' },
        redaktion,
        null,
      );
      expect(e.warnung).toBeNull();
    });
    const m = await warten(async () => {
      const x = await manifest();
      return x && JSON.parse(x.inhalt).playlists[0]?.folien.length === 2 ? x : null;
    });
    const umschlag = umschlagSchema.parse({ ...m, erstellt_am: m.erstellt_am.toISOString() });
    const inhalt = manifestPruefen(JSON.parse(umschlag.inhalt));
    expect(inhalt.bildschirm).toMatchObject({
      id: bildschirmId,
      ausrichtung: 'quer',
      aufloesung: { breite: 1920, hoehe: 1080 },
      zeitzone: 'Europe/Berlin',
    });
    expect(inhalt.abschaltzeit).toEqual({ aus_ab: '23:00', an_um: '06:00', wochenende: false });
    expect(inhalt.zeitplan).toHaveLength(1);
    expect(inhalt.playlists[0]!.folien.map((f) => [f.art, f.dauer_ms])).toEqual([
      ['bild', 10_000],
      ['video', 2000],
    ]);
    expect(inhalt.dateien).toHaveLength(2);
    expect(
      signaturPruefen(umschlag.inhalt, umschlag.signatur, umschlag.zertifikat, wurzel.certPem),
    ).toBe(true);
    expect(
      signaturPruefen(
        umschlag.inhalt.replace('Foyer', 'F0yer'),
        umschlag.signatur,
        umschlag.zertifikat,
        wurzel.certPem,
      ),
    ).toBe(false);
  });

  it('gives a new version after a new focal point, none without change', async () => {
    const vorher = (await manifest())!;
    const hochVorher = (await varianten(bildId)).hoch!.sha256;
    // Building again without changes keeps the version.
    await dienst.boss.send('manifest.bauen', null);
    await new Promise((r) => setTimeout(r, 1500));
    expect((await manifest())!.version).toBe(vorher.version);

    // Only the focal point moves: both crops change.
    await withContext(db.appPool, ctx, (c) =>
      updateMedium(c, bildId, { name: 'Plakat', fokus: { x: 0, y: 0 } }, redaktion, null),
    );
    await warten(async () => {
      const v = await varianten(bildId);
      return v.hoch && v.hoch.sha256 !== hochVorher ? v : null;
    });
    const nachher = await warten(async () => {
      const x = await manifest();
      return x && x.version !== vorher.version ? x : null;
    });
    expect(nachher.version).not.toBe(vorher.version);
  });
});

describe('server certificates', () => {
  it('issued both certificates at start and reported them', async () => {
    const r = await db.owner.query<{ art: string }>(
      'SELECT art FROM server_zertifikate WHERE gueltig_bis IS NOT NULL ORDER BY art',
    );
    expect(r.rows.map((x) => x.art)).toEqual(['gateway', 'manifest', 'zwischen']);
  });

  it('renews 30 days before expiry and signs all manifests again', async () => {
    const vorher = (await manifest())!;
    pruefJetzt = new Date(Date.now() + 380 * 864e5);
    await dienst.boss.send('zertifikate.pruefen', null);
    const nachher = await warten(async () => {
      const x = await manifest();
      return x && x.zertifikat !== vorher.zertifikat ? x : null;
    });
    pruefJetzt = undefined;
    expect(nachher.version).toBe(vorher.version);
    expect(
      signaturPruefen(nachher.inhalt, nachher.signatur, nachher.zertifikat, wurzel.certPem),
    ).toBe(true);
    const log = await db.owner.query<{ objekt: string }>(
      "SELECT objekt FROM audit_log WHERE aktion = 'zertifikat_erneuert' AND ergebnis = 'ok' ORDER BY id",
    );
    expect(log.rows.map((x) => x.objekt)).toEqual(['gateway', 'manifest', 'gateway', 'manifest']);
  });
});

describe('cleanup jobs', () => {
  it('removes unused files after a day and keeps used ones', async () => {
    const e = await empfangen(root, Readable.from([Buffer.from('nicht verwendet')]), () => 1000);
    await uebernehmen(root, e.pfad, e.sha256);
    await db.owner.query(
      "INSERT INTO dateien (sha256, mime, groesse, erstellt_am) VALUES ($1, 'image/png', 15, now() - interval '2 days')",
      [e.sha256],
    );
    const vorher = await db.owner.query<{ n: number }>('SELECT count(*)::int AS n FROM dateien');
    expect(await dateienAufraeumen(dienst.pool, root)).toBe(1);
    await expect(stat(dateiPfad(root, e.sha256))).rejects.toThrow();
    const nachher = await db.owner.query<{ n: number }>('SELECT count(*)::int AS n FROM dateien');
    expect(nachher.rows[0]!.n).toBe(vorher.rows[0]!.n - 1);
  });

  it('runs the hourly cleanups with the rights of the jobs role', async () => {
    await expect(kopplungenAufraeumen(dienst.pool)).resolves.toBeGreaterThanOrEqual(0);
    await expect(anmeldungAufraeumen(dienst.pool)).resolves.toBeGreaterThanOrEqual(0);
    await expect(protokollBereinigen(dienst.pool)).resolves.toBeGreaterThanOrEqual(0);
  });
});
