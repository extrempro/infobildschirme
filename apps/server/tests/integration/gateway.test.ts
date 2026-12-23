// Acceptance of phase 3: a simulated player pairs, connects via mTLS, sends heartbeats,
// receives a command and acknowledges it; a locked player is rejected.
import { X509Certificate, randomBytes, sign } from 'node:crypto';
import { connect as tlsConnect } from 'node:tls';
import { mkdtemp, rm } from 'node:fs/promises';
import { request } from 'node:https';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { WebSocket } from 'ws';
import { livePruefen } from '@infobildschirme/manifest';
import {
  createIntermediate,
  createRoot,
  issueGatewayCert,
  loadCa,
  type PemPaar,
} from '../../src/lib/server/ca/ca.ts';
import { withContext, type DbContext } from '../../src/lib/server/db/context.ts';
import { lockPlayer, sendBefehl } from '../../src/lib/server/bildschirme.ts';
import { startGateway, type Gateway } from '../../src/lib/server/gateway/server.ts';
import { speichern } from '../../src/lib/server/medien/ablage.ts';
import {
  confirmPairing,
  findWaiting,
  pickup,
  requestPairing,
} from '../../src/lib/server/kopplung.ts';
import { createTestDb, type TestDb } from '../db/setup.ts';
import { simPlayer, zufallsCode, type SimPlayer as BasisPlayer } from '../support/sim-player.ts';
import {
  erneuerungsText,
  geraetTauschen,
  neuKoppeln,
  wartetAufNeuKoppeln,
  zertifikatErneuern,
} from '../../src/lib/server/geraet.ts';

const key = randomBytes(32);
const admin = { id: '00000000-0000-4000-8000-000000000001', anzeigename: '[Name IT]' };

let gatewayOptionen: Parameters<typeof startGateway>[0];
let db: TestDb;
let root: PemPaar;
let zwischen: PemPaar;
let gateway: Gateway;
let medien: string;
let voll: DbContext;
let gruppeId: string;
let standortId: string;

interface SimPlayer extends BasisPlayer {
  zertifikat?: string;
  bildschirmId?: string;
}

async function koppeln(p: SimPlayer, code: string, name: string): Promise<void> {
  const { abholToken } = await requestPairing(
    db.appPool,
    { code, csr: p.csrPem, geraetekennung: p.kennung, ip: '10.0.0.20' },
    key,
  );
  expect(await pickup(db.appPool, abholToken)).toEqual({ status: 'wartend' });
  const ca = await loadCa(zwischen);
  const r = await withContext(db.appPool, voll, async (c) => {
    const k = await findWaiting(c, code.toLowerCase(), key);
    expect(k?.geraetekennung).toBe(p.kennung);
    return confirmPairing(
      c,
      { kopplungId: k!.id, name, standortId, gruppeId, montage: 'quer' },
      ca,
      zwischen.certPem,
      admin,
      null,
    );
  });
  const abgeholt = await pickup(db.appPool, abholToken);
  expect(abgeholt?.status).toBe('bestaetigt');
  p.zertifikat = abgeholt && abgeholt.status === 'bestaetigt' ? abgeholt.zertifikat : undefined;
  p.bildschirmId = r.bildschirmId;
  // The certificate is handed out once only.
  expect(await pickup(db.appPool, abholToken)).toEqual({ status: 'abgelehnt' });
}

function verbinden(
  p: { keyPem: string; zertifikat?: string },
  port = gateway.port,
): Promise<WebSocket> {
  return new Promise((resolve, reject) => {
    const ws = new WebSocket(`wss://localhost:${port}/v1/verbinden`, {
      key: p.keyPem,
      cert: p.zertifikat,
      ca: root.certPem,
      minVersion: 'TLSv1.3',
    });
    ws.once('open', () => resolve(ws));
    ws.once('unexpected-response', (_req, res) => reject(new Error(`HTTP ${res.statusCode}`)));
    ws.once('error', reject);
  });
}

function holen(
  p: { keyPem: string; zertifikat?: string },
  kopf: Record<string, string> = {},
  pfad = '/v1/manifest',
): Promise<{ status: number; body: string; etag?: string; range?: string }> {
  return new Promise((resolve, reject) => {
    const req = request(
      {
        host: 'localhost',
        port: gateway.port,
        path: pfad,
        key: p.keyPem,
        cert: p.zertifikat,
        ca: root.certPem,
        minVersion: 'TLSv1.3',
        headers: kopf,
      },
      (res) => {
        let body = '';
        res.on('data', (d: Buffer) => (body += d.toString()));
        res.on('end', () =>
          resolve({
            status: res.statusCode ?? 0,
            body,
            etag: res.headers.etag as string,
            range: res.headers['content-range'] as string,
          }),
        );
      },
    );
    req.on('error', reject);
    req.end();
  });
}

/** POST over mTLS (upload of a diagnosis command); returns the status. */
function senden(
  p: { keyPem: string; zertifikat?: string },
  pfad: string,
  kopf: Record<string, string>,
  body: Buffer | string,
): Promise<number> {
  return new Promise((resolve, reject) => {
    const req = request(
      {
        host: 'localhost',
        port: gateway.port,
        path: pfad,
        method: 'POST',
        key: p.keyPem,
        cert: p.zertifikat,
        ca: root.certPem,
        minVersion: 'TLSv1.3',
        headers: kopf,
      },
      (res) => {
        res.resume();
        res.on('end', () => resolve(res.statusCode ?? 0));
      },
    );
    req.on('error', reject);
    req.end(body);
  });
}

function naechsteNachricht(ws: WebSocket): Promise<Record<string, unknown>> {
  return new Promise((resolve) => ws.once('message', (d) => resolve(JSON.parse(d.toString()))));
}

function geschlossen(ws: WebSocket): Promise<number> {
  return new Promise((resolve) => ws.once('close', (code) => resolve(code)));
}

async function warten<T>(fn: () => Promise<T>, ok: (v: T) => boolean, ms = 5_000): Promise<T> {
  const ende = Date.now() + ms;
  for (;;) {
    const v = await fn();
    if (ok(v) || Date.now() > ende) return v;
    await new Promise((r) => setTimeout(r, 50));
  }
}

beforeAll(async () => {
  db = await createTestDb();
  root = await createRoot();
  zwischen = await createIntermediate(root);
  const gw = await issueGatewayCert(zwischen, ['localhost', '127.0.0.1']);
  const { rows } = await db.appPool.query<{ id: string }>('SELECT id FROM bereiche_liste()');
  voll = { bereiche: rows.map((r) => r.id), voll: true };
  const bereich = (
    await db.owner.query<{ id: string }>("SELECT id FROM bereiche WHERE kuerzel = 'oeffentlich'")
  ).rows[0]!.id;
  gruppeId = (
    await db.owner.query<{ id: string }>(
      "INSERT INTO gruppen (bereich_id, name) VALUES ($1, 'Gruppe A') RETURNING id",
      [bereich],
    )
  ).rows[0]!.id;
  standortId = (
    await db.owner.query<{ id: string }>(
      "INSERT INTO standorte (kuerzel, name) VALUES ('a', 'Standort A') RETURNING id",
    )
  ).rows[0]!.id;
  medien = await mkdtemp(join(tmpdir(), 'gateway-medien-'));
  gatewayOptionen = {
    medienRoot: medien,
    tls: {
      key: gw.keyPem,
      cert: gw.certPem + zwischen.certPem,
      ca: [zwischen.certPem, root.certPem],
    },
    pool: db.gatewayPool,
    listen: { connectionString: db.gatewayUrl },
    port: 0,
    host: '127.0.0.1',
    // Frequent pings: the latency is known before the first heartbeat of a test.
    pingMs: 200,
    log: () => undefined,
  };
  gateway = await startGateway(gatewayOptionen);
});

afterAll(async () => {
  await gateway?.close();
  await db?.drop();
  await rm(medien, { recursive: true, force: true });
});

describe('Gateway mit mTLS', () => {
  const player: Promise<SimPlayer> = simPlayer();

  it('Player koppelt sich, verbindet sich, meldet sich und sendet Heartbeats', async () => {
    const p = await player;
    await koppeln(p, 'AB3K7M', 'Foyer links');
    const ws = await verbinden(p);
    ws.send(JSON.stringify({ v: 1, typ: 'hello', version: '0.1.0', image: 'debian-13-test' }));
    ws.send(
      JSON.stringify({
        v: 1,
        typ: 'heartbeat',
        messwerte: { temperatur_c: 48, speicher_belegt_prozent: 20 },
      }),
    );
    const b = await warten(
      async () =>
        (
          await db.owner.query(
            'SELECT letzter_heartbeat, messwerte FROM bildschirme WHERE id = $1',
            [p.bildschirmId],
          )
        ).rows[0],
      (r) => r.messwerte?.temperatur_c === 48,
    );
    expect(b.letzter_heartbeat).not.toBeNull();
    const v = (
      await db.owner.query('SELECT version, image FROM player WHERE bildschirm_id = $1', [
        p.bildschirmId,
      ])
    ).rows[0];
    expect(v).toEqual({ version: '0.1.0', image: 'debian-13-test' });

    // Device details (agent 0.107.0) are stored with the player.
    ws.send(
      JSON.stringify({
        v: 1,
        typ: 'hello',
        version: '0.107.0',
        image: 'debian-13-test',
        geraet: { hersteller: 'Hersteller A', modell: 'Mini-PC X', ram_mb: 8000 },
      }),
    );
    const g = await warten(
      async () =>
        (
          await db.owner.query<{ geraet: Record<string, unknown> | null }>(
            'SELECT geraet FROM player WHERE bildschirm_id = $1',
            [p.bildschirmId],
          )
        ).rows[0]!.geraet,
      (r) => r !== null,
    );
    expect(g).toEqual({ hersteller: 'Hersteller A', modell: 'Mini-PC X', ram_mb: 8000 });

    // Input of the display (0.110.0): learnt from a check over RS232.
    ws.send(
      JSON.stringify({
        v: 1,
        typ: 'heartbeat',
        messwerte: {
          display: {
            steuerbar: true,
            aus: false,
            steuerung: { art: 'mdc', eingang: 'HDMI 2', geprueft: new Date().toISOString() },
          },
        },
      }),
    );
    const eingang = await warten(
      async () =>
        (
          await db.owner.query<{ display_eingang: string | null }>(
            'SELECT display_eingang FROM bildschirme WHERE id = $1',
            [p.bildschirmId],
          )
        ).rows[0]!.display_eingang,
      (r) => r !== null,
    );
    expect(eingang).toBe('HDMI 2');

    // Network and playback (agent 0.17.0); the latency is measured by the gateway.
    await new Promise((r) => setTimeout(r, 500));
    ws.send(
      JSON.stringify({
        v: 1,
        typ: 'heartbeat',
        messwerte: {
          temperatur_c: 49,
          netz: { art: 'kabel', schnittstelle: 'enp2s0', adresse: '10.0.0.23/24' },
          wiedergabe: { zustand: 'playlist', playlist: 'Foyer', folie: 1, folien: 2 },
        },
      }),
    );
    const m = await warten(
      async () =>
        (
          await db.owner.query<{ messwerte: Record<string, unknown> }>(
            'SELECT messwerte FROM bildschirme WHERE id = $1',
            [p.bildschirmId],
          )
        ).rows[0]!.messwerte,
      (r) => r.temperatur_c === 49,
    );
    expect(m.netz).toEqual({ art: 'kabel', schnittstelle: 'enp2s0', adresse: '10.0.0.23/24' });
    expect(m.wiedergabe).toMatchObject({ playlist: 'Foyer', folie: 1 });
    expect(typeof m.latenz_ms).toBe('number');
    expect(m.latenz_ms as number).toBeGreaterThanOrEqual(0);

    // Clock (agent 0.69.0): the gateway stores the offset against its own clock.
    ws.send(
      JSON.stringify({
        v: 1,
        typ: 'heartbeat',
        messwerte: { temperatur_c: 50, uhr_ms: Date.now() + 120_000 },
      }),
    );
    const u = await warten(
      async () =>
        (
          await db.owner.query<{ messwerte: Record<string, unknown> }>(
            'SELECT messwerte FROM bildschirme WHERE id = $1',
            [p.bildschirmId],
          )
        ).rows[0]!.messwerte,
      (r) => r.temperatur_c === 50,
    );
    expect(u.uhr_abweichung_s as number).toBeGreaterThan(115);
    expect(u.uhr_abweichung_s as number).toBeLessThan(125);
    ws.close();
  });

  it('kündigt den eigenen Neustart mit 1012 an (kein Abbruch für den Player)', async () => {
    const p = await player;
    const zweites = await startGateway({ ...gatewayOptionen, port: 0 });
    const ws = await verbinden(p, zweites.port);
    const code = geschlossen(ws);
    await zweites.close();
    expect(await code).toBe(1012);
  });

  it('übernimmt ein erneuertes Server-Zertifikat ohne Neustart', async () => {
    const p = await player;
    const seriennummer = () =>
      new Promise<string>((resolve, reject) => {
        const s = tlsConnect(
          {
            host: '127.0.0.1',
            port: gateway.port,
            servername: 'localhost',
            ca: [root.certPem],
            key: p.keyPem,
            cert: p.zertifikat,
          },
          () => {
            resolve(s.getPeerX509Certificate()!.serialNumber);
            s.end();
          },
        );
        s.on('error', reject);
      });
    const vorher = await seriennummer();
    const neu = await issueGatewayCert(zwischen, ['localhost', '127.0.0.1']);
    gateway.tlsNeuLaden({
      key: neu.keyPem,
      cert: neu.certPem + zwischen.certPem,
      ca: [zwischen.certPem, root.certPem],
    });
    const nachher = await seriennummer();
    expect(nachher).not.toBe(vorher);
    expect(nachher).toBe(new X509Certificate(neu.certPem).serialNumber);
    // The connection test above still works with the new certificate.
    const ws = await verbinden(p);
    ws.close();
  });

  it('Player erfährt neue Manifest-Versionen und holt das Manifest per HTTPS', async () => {
    const p: SimPlayer = await simPlayer();
    await koppeln(p, 'MN4P7Q', 'Stele');
    const kette = '-----BEGIN CERTIFICATE-----\nTEST\n-----END CERTIFICATE-----\n';
    await db.owner.query(
      `INSERT INTO manifeste (bildschirm_id, version, inhalt, signatur, zertifikat)
       VALUES ($1, $2, '{"schema":1}', 'c2lnbmF0dXI=', $3)`,
      [p.bildschirmId, 'a'.repeat(32), kette],
    );
    const ws = await verbinden(p);
    const erste = naechsteNachricht(ws);
    ws.send(JSON.stringify({ v: 1, typ: 'hello', version: '0.1.0', image: 'debian-13-test' }));
    expect(await erste).toEqual({ v: 1, typ: 'manifest', version: 'a'.repeat(32) });

    const r = await holen(p);
    expect(r.status).toBe(200);
    expect(JSON.parse(r.body)).toMatchObject({
      version: 'a'.repeat(32),
      inhalt: '{"schema":1}',
      signatur: 'c2lnbmF0dXI=',
      zertifikat: kette,
    });
    expect((await holen(p, { 'If-None-Match': r.etag! })).status).toBe(304);

    const zweite = naechsteNachricht(ws);
    await db.owner.query('UPDATE manifeste SET version = $2 WHERE bildschirm_id = $1', [
      p.bildschirmId,
      'b'.repeat(32),
    ]);
    expect(await zweite).toEqual({ v: 1, typ: 'manifest', version: 'b'.repeat(32) });
    ws.close();
    await geschlossen(ws);

    // Without a client certificate the TLS handshake already fails.
    await expect(holen({ keyPem: undefined as unknown as string })).rejects.toThrow();
  });

  it('Live-Daten: nur die Datenquellen, die das Manifest des Bildschirms nennt', async () => {
    const p: SimPlayer = await simPlayer();
    await koppeln(p, zufallsCode(), 'Stele');
    const b = await db.owner.query<{ bereich_id: string }>(
      'SELECT bereich_id FROM bildschirme WHERE id = $1',
      [p.bildschirmId],
    );
    const quelle = async (name: string) =>
      (
        await db.owner.query<{ id: string }>(
          `INSERT INTO datenquellen (bereich_id, art, name, adresse, geheimnis, stand, stand_am)
           VALUES ($1, 'zabbix', $2, 'https://zabbix.example.com', 'zabbix-token',
                   '{"version":"8.0.0","hosts":3,"probleme":[0,0,1,0,2,0]}', now())
           RETURNING id`,
          [b.rows[0]!.bereich_id, name],
        )
      ).rows[0]!.id;
    const genannt = await quelle('Monitoring A');
    await quelle('Monitoring B');
    const inhalt = JSON.stringify({
      schema: 1,
      playlists: [
        {
          folien: [
            { art: 'vorlage', vorlage: 'zabbix', quelle: genannt },
            { art: 'vorlage', vorlage: 'fokus', quelle: '00000000-0000-4000-8000-000000000000' },
          ],
        },
      ],
    });
    const ohne = await holen(p, {}, '/v1/live');
    expect(ohne.status).toBe(200);
    expect(JSON.parse(ohne.body).quellen).toEqual({});
    await db.owner.query(
      `INSERT INTO manifeste (bildschirm_id, version, inhalt, signatur, zertifikat)
       VALUES ($1, $2, $3, 'c2lnbmF0dXI=', 'x')`,
      [p.bildschirmId, 'c'.repeat(32), inhalt],
    );
    const r = await holen(p, {}, '/v1/live');
    expect(r.status).toBe(200);
    const live = livePruefen(JSON.parse(r.body));
    expect(live).not.toBeNull();
    expect(Object.keys(live!.quellen)).toEqual([genannt]);
    expect(live!.quellen[genannt]).toMatchObject({
      name: 'Monitoring A',
      stand: { hosts: 3, probleme: [0, 0, 1, 0, 2, 0] },
      fehler: null,
    });
    // no address and no secret name leave the server
    expect(r.body).not.toContain('example.com');
    expect(r.body).not.toContain('zabbix-token');

    // „Statistik“ (0.114.0): only the series of the items and period the manifest names
    const bereich = b.rows[0]!.bereich_id;
    for (const [itemid, name] of [
      ['101', 'CPU-Last'],
      ['102', 'Freier Speicher'],
    ]) {
      await db.owner.query(
        `INSERT INTO datenquellen_items (datenquelle_id, bereich_id, itemid, host, name, schluessel, einheit, wertart)
         VALUES ($1, $2, $3, 'Server A', $4, 'k', '%', 0)`,
        [genannt, bereich, itemid, name],
      );
      for (const zeitraum of ['24h', '7d']) {
        await db.owner.query(
          `INSERT INTO datenquellen_reihen (datenquelle_id, bereich_id, itemid, zeitraum, punkte)
           VALUES ($1, $2, $3, $4, '[[1800000000, 12.5]]')`,
          [genannt, bereich, itemid, zeitraum],
        );
      }
    }
    const mitStatistik = JSON.stringify({
      schema: 1,
      playlists: [
        {
          folien: [
            {
              art: 'vorlage',
              vorlage: 'zabbix',
              quelle: genannt,
              ansicht: 'statistik',
              items: ['101'],
              zeitraum: '24h',
            },
          ],
        },
      ],
    });
    await db.owner.query(
      'UPDATE manifeste SET inhalt = $2, version = $3 WHERE bildschirm_id = $1',
      [p.bildschirmId, mitStatistik, 'd'.repeat(32)],
    );
    const s = livePruefen(JSON.parse((await holen(p, {}, '/v1/live')).body));
    expect(Object.keys(s!.quellen[genannt]!.reihen!)).toEqual(['101|24h']);
    expect(s!.quellen[genannt]!.reihen!['101|24h']).toMatchObject({
      name: 'CPU-Last',
      host: 'Server A',
      einheit: '%',
      punkte: [[1800000000, 12.5]],
    });
  });

  it('Player lädt nur Dateien aus seinem Manifest, auch ab einer Stelle (Fortsetzen)', async () => {
    const p: SimPlayer = await simPlayer();
    await koppeln(p, 'DT4P7Q', 'Kasse');
    const inhalt = Buffer.from('0123456789abcdefghij');
    const sha = await speichern(medien, inhalt);
    const fremd = await speichern(medien, Buffer.from('gehört zu einem anderen Bildschirm'));
    await db.owner.query(
      `INSERT INTO dateien (sha256, mime, groesse) VALUES ($1, 'image/webp', 20), ($2, 'image/webp', 33)`,
      [sha, fremd],
    );
    await db.owner.query(
      `INSERT INTO manifeste (bildschirm_id, version, inhalt, signatur, zertifikat)
       VALUES ($1, $2, $3, 'c2ln', 'x')`,
      [
        p.bildschirmId,
        'c'.repeat(32),
        JSON.stringify({ dateien: [{ sha256: sha, groesse: 20, mime: 'image/webp' }] }),
      ],
    );
    const ganz = await holen(p, {}, `/v1/dateien/${sha}`);
    expect([ganz.status, ganz.body, ganz.etag]).toEqual([200, inhalt.toString(), `"${sha}"`]);
    const rest = await holen(p, { Range: 'bytes=10-' }, `/v1/dateien/${sha}`);
    expect([rest.status, rest.body, rest.range]).toEqual([206, 'abcdefghij', 'bytes 10-19/20']);
    expect((await holen(p, { Range: 'bytes=20-' }, `/v1/dateien/${sha}`)).status).toBe(416);
    // Not in this player's manifest, unknown, malformed
    expect((await holen(p, {}, `/v1/dateien/${fremd}`)).status).toBe(404);
    expect((await holen(p, {}, `/v1/dateien/${'f'.repeat(64)}`)).status).toBe(404);
    expect((await holen(p, {}, '/v1/dateien/..%2F..%2Fetc')).status).toBe(404);
  });

  it('Player lädt die Dateien des Updates aus seinem Manifest und meldet den Stand', async () => {
    const p: SimPlayer = await simPlayer();
    await koppeln(p, 'UP4D7Q', 'Lager');
    const system = Buffer.from('system-abbild-gepackt');
    const kernel = Buffer.from('kernel');
    const shaSystem = await speichern(medien, system);
    const shaKernel = await speichern(medien, kernel);
    const fremd = await speichern(medien, Buffer.from('nicht im Update'));
    const inhalt = JSON.stringify({
      art: 'infobildschirme-update',
      version: '0.12.0',
      system: { datei: 'system.raw.zst', sha256: shaSystem, groesse: system.length },
      kernel: { datei: 'kernel.efi', sha256: shaKernel, groesse: kernel.length },
    });
    await db.owner.query(
      `INSERT INTO manifeste (bildschirm_id, version, inhalt, signatur, zertifikat)
       VALUES ($1, $2, $3, 'c2ln', 'x')`,
      [p.bildschirmId, 'd'.repeat(32), JSON.stringify({ dateien: [], update: { inhalt } })],
    );
    const s = await holen(p, {}, `/v1/dateien/${shaSystem}`);
    expect([s.status, s.body]).toEqual([200, system.toString()]);
    const rest = await holen(p, { Range: 'bytes=7-' }, `/v1/dateien/${shaSystem}`);
    expect([rest.status, rest.body]).toEqual([206, system.subarray(7).toString()]);
    expect((await holen(p, {}, `/v1/dateien/${shaKernel}`)).body).toBe('kernel');
    expect((await holen(p, {}, `/v1/dateien/${fremd}`)).status).toBe(404);

    const ws = await verbinden(p);
    ws.send(JSON.stringify({ v: 1, typ: 'hello', version: '0.12.0', image: 'debian-13-test' }));
    ws.send(
      JSON.stringify({
        v: 1,
        typ: 'update_stand',
        version: '0.12.0',
        zustand: 'fehler',
        meldung: 'Signatur stimmt nicht',
      }),
    );
    const stand = await warten(
      async () =>
        (
          await db.owner.query<{ zustand: string; meldung: string }>(
            `SELECT s.zustand, s.meldung FROM player_update_stand s
               JOIN player pl ON pl.id = s.player_id WHERE pl.bildschirm_id = $1`,
            [p.bildschirmId],
          )
        ).rows[0],
      (r) => r?.zustand === 'fehler',
    );
    expect(stand?.meldung).toBe('Signatur stimmt nicht');
    // Progress while loading; bytes over the total are not stored.
    ws.send(
      JSON.stringify({
        v: 1,
        typ: 'update_stand',
        version: '0.12.0',
        zustand: 'laedt',
        bytes: 400,
        gesamt: 1000,
      }),
    );
    const laden = await warten(
      async () =>
        (
          await db.owner.query<{ zustand: string; bytes: string; gesamt: string }>(
            `SELECT s.zustand, s.bytes::text, s.gesamt::text FROM player_update_stand s
               JOIN player pl ON pl.id = s.player_id WHERE pl.bildschirm_id = $1`,
            [p.bildschirmId],
          )
        ).rows[0],
      (r) => r?.zustand === 'laedt',
    );
    expect(laden).toEqual({ zustand: 'laedt', bytes: '400', gesamt: '1000' });
    ws.send(
      JSON.stringify({
        v: 1,
        typ: 'update_stand',
        version: '0.12.0',
        zustand: 'laedt',
        bytes: 2000,
        gesamt: 1000,
      }),
    );
    const zuviel = await warten(
      async () =>
        (
          await db.owner.query<{ bytes: string | null }>(
            `SELECT s.bytes::text FROM player_update_stand s
               JOIN player pl ON pl.id = s.player_id WHERE pl.bildschirm_id = $1`,
            [p.bildschirmId],
          )
        ).rows[0],
      (r) => r?.bytes === null,
    );
    expect(zuviel?.bytes).toBeNull();
    // Unknown state or version with a path: ignored (counts as invalid message).
    // The agent package has its own row (0.136.0).
    ws.send(
      JSON.stringify({
        v: 1,
        typ: 'update_stand',
        art: 'agent',
        version: '0.13.0',
        zustand: 'bereit',
      }),
    );
    const agent = await warten(
      async () =>
        (
          await db.owner.query<{ version: string }>(
            `SELECT s.version FROM player_update_stand s JOIN player pl ON pl.id = s.player_id
              WHERE pl.bildschirm_id = $1 AND s.art = 'agent' AND s.zustand = 'bereit'`,
            [p.bildschirmId],
          )
        ).rows[0],
      (r) => !!r,
    );
    expect(agent?.version).toBe('0.13.0');
    ws.send(JSON.stringify({ v: 1, typ: 'update_stand', version: '../x', zustand: 'aktuell' }));
    ws.close();
    await geschlossen(ws);
  });

  it('Player empfängt einen Befehl und bestätigt ihn; Ergebnis steht im Protokoll', async () => {
    const p = await player;
    const ws = await verbinden(p);
    await warten(
      async () => gateway.verbunden().length,
      (n) => n === 1,
    );
    const nachricht = naechsteNachricht(ws);
    const befehlId = await withContext(db.appPool, voll, (c) =>
      sendBefehl(
        c,
        { id: p.bildschirmId!, bereich_id: voll.bereiche[0]!, name: 'Foyer links' },
        'identifizieren',
        admin,
        null,
      ),
    );
    const cmd = await nachricht;
    expect(cmd).toEqual({ v: 1, typ: 'command', id: befehlId, befehl: 'identifizieren' });
    ws.send(JSON.stringify({ v: 1, typ: 'ack', id: befehlId, ok: true }));
    const r = await warten(
      async () =>
        (await db.owner.query('SELECT status FROM befehle WHERE id = $1', [befehlId])).rows[0],
      (x) => x.status === 'ok',
    );
    expect(r.status).toBe('ok');
    const log = await db.owner.query(
      "SELECT ergebnis FROM audit_log WHERE aktion = 'befehl_ergebnis' AND details->>'befehl' = $1",
      [befehlId],
    );
    expect(log.rows).toEqual([{ ergebnis: 'ok' }]);
    ws.close();
    await geschlossen(ws);
  });

  it('Screenshot und Logs: nur zum gesendeten Befehl dieser Art, geprüft und einmal', async () => {
    const p = await player;
    const ws = await verbinden(p);
    await warten(
      async () => gateway.verbunden().length,
      (n) => n === 1,
    );
    const ziel = { id: p.bildschirmId!, bereich_id: voll.bereiche[0]!, name: 'Foyer links' };
    const befehl = async (art: 'screenshot' | 'logs') => {
      const nachricht = naechsteNachricht(ws);
      const id = await withContext(db.appPool, voll, (c) => sendBefehl(c, ziel, art, admin, null));
      expect(await nachricht).toMatchObject({ typ: 'command', id, befehl: art });
      return id;
    };
    const jpeg = Buffer.concat([Buffer.from([0xff, 0xd8, 0xff, 0xe0]), Buffer.alloc(100, 1)]);

    const shot = await befehl('screenshot');
    const typ = { 'Content-Type': 'image/jpeg' };
    expect(await senden(p, '/v1/screenshot', { ...typ }, jpeg)).toBe(400); // without command
    expect(await senden(p, '/v1/screenshot', { ...typ, 'X-Befehl': shot }, 'kein jpeg')).toBe(415);
    expect(await senden(p, '/v1/logs', { 'X-Befehl': shot }, '{"zeilen":[]}')).toBe(409);
    expect(await senden(p, '/v1/screenshot', { ...typ, 'X-Befehl': shot }, jpeg)).toBe(204);
    expect(await senden(p, '/v1/screenshot', { ...typ, 'X-Befehl': shot }, jpeg)).toBe(409);
    const s = await db.owner.query<{ groesse: number; daten: Buffer }>(
      'SELECT groesse, daten FROM screenshots WHERE befehl_id = $1',
      [shot],
    );
    expect(s.rows[0]!.groesse).toBe(jpeg.length);
    expect(s.rows[0]!.daten.equals(jpeg)).toBe(true);
    // Too large: refused before it is read
    expect(
      await senden(
        p,
        '/v1/screenshot',
        { ...typ, 'X-Befehl': shot },
        Buffer.alloc(6 * 1024 * 1024),
      ),
    ).toBe(413);

    const logs = await befehl('logs');
    const zeile = { t: '2027-01-13T09:00:00Z', p: 4, q: 'kernel', m: 'firmware: failed to load' };
    expect(
      await senden(
        p,
        '/v1/logs',
        { 'X-Befehl': logs },
        JSON.stringify({ zeilen: [{ ...zeile, x: 1 }] }),
      ),
    ).toBe(400);
    expect(await senden(p, '/v1/logs', { 'X-Befehl': logs }, 'kaputt')).toBe(400);
    expect(
      await senden(p, '/v1/logs', { 'X-Befehl': logs }, JSON.stringify({ zeilen: [zeile] })),
    ).toBe(204);
    const l = await db.owner.query('SELECT zeilen FROM player_logs WHERE befehl_id = $1', [logs]);
    expect(l.rows[0]!.zeilen).toEqual([zeile]);

    // The app reads them only with full view (IT)
    const ohne = await withContext(
      db.appPool,
      { bereiche: voll.bereiche, voll: false },
      async (c) =>
        (await c.query('SELECT 1 FROM screenshots UNION ALL SELECT 1 FROM player_logs')).rowCount,
    );
    expect(ohne).toBe(0);
    for (const id of [shot, logs]) ws.send(JSON.stringify({ v: 1, typ: 'ack', id, ok: true }));
    ws.close();
    await geschlossen(ws);
  });

  it('Befehl an einen nicht verbundenen Bildschirm wird als nicht zugestellt gemeldet', async () => {
    const p = await player;
    await warten(
      async () => gateway.verbunden().length,
      (n) => n === 0,
    );
    const befehlId = await withContext(db.appPool, voll, (c) =>
      sendBefehl(
        c,
        { id: p.bildschirmId!, bereich_id: voll.bereiche[0]!, name: 'Foyer links' },
        'neu_laden',
        admin,
        null,
      ),
    );
    const r = await warten(
      async () =>
        (await db.owner.query('SELECT status FROM befehle WHERE id = $1', [befehlId])).rows[0],
      (x) => x.status === 'nicht_zugestellt',
    );
    expect(r.status).toBe('nicht_zugestellt');
  });

  it('ungültige Nachrichten werden ignoriert, nach mehreren wird getrennt', async () => {
    const p = await player;
    const ws = await verbinden(p);
    const zu = geschlossen(ws);
    for (let i = 0; i < 5; i++) ws.send(JSON.stringify({ v: 1, typ: 'unbekannt' }));
    expect(await zu).toBe(4002);
  });

  it('gesperrter Player wird sofort getrennt und danach abgewiesen', async () => {
    const p = await player;
    const ws = await verbinden(p);
    await warten(
      async () => gateway.verbunden().length,
      (n) => n === 1,
    );
    const zu = geschlossen(ws);
    await withContext(db.appPool, voll, (c) =>
      lockPlayer(
        c,
        { id: p.bildschirmId!, bereich_id: voll.bereiche[0]!, name: 'Foyer links' },
        admin,
        null,
      ),
    );
    expect(await zu).toBe(4003);
    await expect(verbinden(p)).rejects.toThrow('HTTP 403');
  });

  it('Zertifikat einer fremden CA scheitert schon beim TLS-Handshake', async () => {
    const fremdRoot = await createRoot('Fremde CA');
    const fremdZwischen = await createIntermediate(fremdRoot);
    const fremd = await simPlayer();
    const { signDeviceCsr } = await import('../../src/lib/server/ca/ca.ts');
    const cert = await signDeviceCsr(
      await loadCa(fremdZwischen),
      fremd.csrPem,
      '22222222-2222-4222-8222-222222222222',
    );
    await expect(
      verbinden({ keyPem: fremd.keyPem, zertifikat: cert.certPem + fremdZwischen.certPem }),
    ).rejects.toThrow();
  });

  it('ohne Client-Zertifikat keine Verbindung', async () => {
    await expect(verbinden({ keyPem: undefined as unknown as string })).rejects.toThrow();
  });

  it('ein vergebener Code wird abgelehnt, solange er wartet', async () => {
    const a = await simPlayer();
    const b = await simPlayer();
    await requestPairing(
      db.appPool,
      { code: 'ZZ9ZZ9', csr: a.csrPem, geraetekennung: a.kennung, ip: null },
      key,
    );
    await expect(
      requestPairing(
        db.appPool,
        { code: 'ZZ9ZZ9', csr: b.csrPem, geraetekennung: b.kennung, ip: null },
        key,
      ),
    ).rejects.toMatchObject({ code: 'code_vergeben' });
  });
});

describe('Lebenszyklus des Geräts (Spec 6.1)', () => {
  /** Signature of the agent with its current key over the renewal request. */
  function signieren(keyPem: string, zeit: string, csr: string): string {
    return sign('sha256', Buffer.from(erneuerungsText(zeit, csr)), {
      key: keyPem,
      dsaEncoding: 'der',
    }).toString('base64');
  }
  const blatt = (kette: string) => kette.slice(0, kette.indexOf('-----END CERTIFICATE-----') + 26);

  it('Erneuerung: neuer Schlüssel, altes Zertifikat gilt weiter; Fälschungen abgelehnt', async () => {
    const alt: SimPlayer = await simPlayer();
    await koppeln(alt, zufallsCode(), 'Erneuerung');
    const neu = await simPlayer();
    const ca = await loadCa(zwischen);
    const zeit = new Date().toISOString();
    const anfrage = {
      zertifikat: blatt(alt.zertifikat!),
      csr: neu.csrPem,
      geraetekennung: alt.kennung,
      zeit,
      signatur: signieren(alt.keyPem, zeit, neu.csrPem),
      ip: '10.0.0.20',
    };
    // forged: signed with the new key, wrong device ID, old time, same key
    await expect(
      zertifikatErneuern(db.appPool, ca, zwischen.certPem, {
        ...anfrage,
        signatur: signieren(neu.keyPem, zeit, neu.csrPem),
      }),
    ).rejects.toMatchObject({ status: 403 });
    await expect(
      zertifikatErneuern(db.appPool, ca, zwischen.certPem, {
        ...anfrage,
        geraetekennung: 'f'.repeat(64),
      }),
    ).rejects.toMatchObject({ status: 403 });
    const frueher = new Date(Date.now() - 10 * 60_000).toISOString();
    await expect(
      zertifikatErneuern(db.appPool, ca, zwischen.certPem, {
        ...anfrage,
        zeit: frueher,
        signatur: signieren(alt.keyPem, frueher, neu.csrPem),
      }),
    ).rejects.toMatchObject({ status: 400 });
    await expect(
      zertifikatErneuern(db.appPool, ca, zwischen.certPem, {
        ...anfrage,
        csr: alt.csrPem,
        signatur: signieren(alt.keyPem, zeit, alt.csrPem),
      }),
    ).rejects.toMatchObject({ status: 400 });

    const r = await zertifikatErneuern(db.appPool, ca, zwischen.certPem, anfrage);
    expect(r.gueltigBis.getTime()).toBeGreaterThan(Date.now() + 300 * 86_400_000);
    const ws = await verbinden({ keyPem: neu.keyPem, zertifikat: r.zertifikat });
    ws.close();
    // the old certificate stays valid until it expires
    const altWs = await verbinden(alt);
    altWs.close();
    // the old one cannot renew again
    await expect(
      zertifikatErneuern(db.appPool, ca, zwischen.certPem, anfrage),
    ).rejects.toMatchObject({ status: 403 });
    const log = await db.owner.query<{ details: { zertifikat_seriennummer: string } }>(
      "SELECT details FROM audit_log WHERE aktion = 'zertifikat_erneuert' AND objekt = $1",
      [alt.bildschirmId],
    );
    expect(log.rows).toHaveLength(1);
    expect(log.rows[0]!.details.zertifikat_seriennummer).toMatch(/^[0-9a-f]+$/);
  });

  it('Neu koppeln: gleiches Gerät fragt neu an, IT bestätigt, altes Zertifikat ungültig', async () => {
    const p: SimPlayer = await simPlayer();
    await koppeln(p, zufallsCode(), 'Neu koppeln');
    const neu = await simPlayer();
    const { abholToken } = await requestPairing(
      db.appPool,
      { code: zufallsCode(), csr: neu.csrPem, geraetekennung: p.kennung, ip: '10.0.0.21' },
      key,
    );
    const ca = await loadCa(zwischen);
    const wartend = await withContext(db.appPool, voll, (c) =>
      wartetAufNeuKoppeln(c, p.bildschirmId!),
    );
    expect(wartend?.geraetekennung).toBe(p.kennung);
    await withContext(db.appPool, voll, (c) =>
      neuKoppeln(c, p.bildschirmId!, wartend!.id, ca, zwischen.certPem, admin, null),
    );
    const abgeholt = await pickup(db.appPool, abholToken);
    expect(abgeholt?.status).toBe('bestaetigt');
    await expect(verbinden(p)).rejects.toThrow('HTTP 403');
    const ws = await verbinden({
      keyPem: neu.keyPem,
      zertifikat: abgeholt?.status === 'bestaetigt' ? abgeholt.zertifikat : undefined,
    });
    ws.close();
    const aktiv = await db.owner.query(
      'SELECT 1 FROM player WHERE bildschirm_id = $1 AND gesperrt_am IS NULL AND ersetzt_am IS NULL',
      [p.bildschirmId],
    );
    expect(aktiv.rowCount).toBe(1);
  });

  it('Gerät tauschen: anderes Gerät mit Code; gleiche Hardware und gesperrte Geräte abgelehnt', async () => {
    const alt: SimPlayer = await simPlayer();
    await koppeln(alt, zufallsCode(), 'Tausch');
    const ca = await loadCa(zwischen);
    // the old device itself: „Neu koppeln“ instead
    const gleichCode = zufallsCode();
    await requestPairing(
      db.appPool,
      { code: gleichCode, csr: alt.csrPem, geraetekennung: alt.kennung, ip: null },
      key,
    );
    await expect(
      withContext(db.appPool, voll, (c) =>
        geraetTauschen(c, alt.bildschirmId!, gleichCode, key, ca, zwischen.certPem, admin, null),
      ),
    ).rejects.toThrow(/Neu koppeln/);

    const neu = await simPlayer();
    const code = zufallsCode();
    const { abholToken } = await requestPairing(
      db.appPool,
      { code, csr: neu.csrPem, geraetekennung: neu.kennung, ip: null },
      key,
    );
    await withContext(db.appPool, voll, (c) =>
      geraetTauschen(c, alt.bildschirmId!, code, key, ca, zwischen.certPem, admin, null),
    );
    const abgeholt = await pickup(db.appPool, abholToken);
    expect(abgeholt?.status).toBe('bestaetigt');
    await expect(verbinden(alt)).rejects.toThrow('HTTP 403');
    const ws = await verbinden({
      keyPem: neu.keyPem,
      zertifikat: abgeholt?.status === 'bestaetigt' ? abgeholt.zertifikat : undefined,
    });
    ws.close();
    const log = await db.owner.query<{ details: { alte_kennung: string; neue_kennung: string } }>(
      "SELECT details FROM audit_log WHERE aktion = 'geraet_getauscht' AND objekt = $1",
      [alt.bildschirmId],
    );
    expect(log.rows[0]!.details).toMatchObject({
      alte_kennung: alt.kennung.slice(0, 12),
      neue_kennung: neu.kennung.slice(0, 12),
    });

    // a locked device gets no code until the lock is lifted
    await withContext(db.appPool, voll, (c) =>
      lockPlayer(
        c,
        { id: alt.bildschirmId!, bereich_id: voll.bereiche[0]!, name: 'Tausch' },
        admin,
        null,
      ),
    );
    await expect(
      requestPairing(
        db.appPool,
        { code: zufallsCode(), csr: neu.csrPem, geraetekennung: neu.kennung, ip: null },
        key,
      ),
    ).rejects.toMatchObject({ code: 'gesperrt' });
  });
});
