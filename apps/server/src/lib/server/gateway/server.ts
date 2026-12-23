// Player gateway (spec 3.2): WebSocket over TLS with mutual certificate check (mTLS).
// Only players connect, outgoing from their side. The gateway uses only its own database
// functions (gateway_*), never the tables directly.
import { createHash } from 'node:crypto';
import { createReadStream } from 'node:fs';
import { createServer, type Server } from 'node:https';
import type { TLSSocket } from 'node:tls';
import pg from 'pg';
import { WebSocket, WebSocketServer } from 'ws';
import { z } from 'zod';
import { dateiPfad } from '../medien/ablage.ts';
import { RateLimiter } from '../ratelimit.ts';
import { liveGroesseWarnung } from './live-groesse.ts';
import {
  commandNachricht,
  logsSchema,
  manifestNachricht,
  MAX_NACHRICHT_BYTES,
  parseEingehend,
  SCHLIESSEN,
  type Befehl,
} from './protocol.ts';

const CLIENT_AUTH_OID = '1.3.6.1.5.5.7.3.2';
export const PFAD = '/v1/verbinden';
export const MANIFEST_PFAD = '/v1/manifest';
/** Live figures of the data sources the manifest names (spec 8.3, 0.113.0). */
export const LIVE_PFAD = '/v1/live';
export const DATEI_PFAD = /^\/v1\/dateien\/([0-9a-f]{64})$/;
/** Uploads for diagnosis commands (spec 6.3) with their size limits. */
export const HOCHLADEN = {
  '/v1/screenshot': 5 * 1024 * 1024,
  '/v1/logs': 2 * 1024 * 1024,
} as const;

export interface GatewayOptions {
  /** Server certificate of the gateway and the CA chain for checking device certificates. */
  tls: { key: string; cert: string; ca: string[] };
  /** Pool with the gateway role (only EXECUTE on gateway_*). */
  pool: pg.Pool;
  /** Connection for LISTEN (commands, locks). */
  listen: pg.ClientConfig;
  port: number;
  host?: string;
  /** Media root (read-only) for file downloads; without it files answer 503. */
  medienRoot?: string | null;
  /** HTTPS requests per player and minute (manifest, files); default 600. */
  anfragenProMinute?: number;
  /** Without a message for this long the connection is closed (heartbeat every 30 s). */
  timeoutMs?: number;
  /** Ping interval (keeps NAT mappings, measures the latency); default min(15 s, timeout/2). */
  pingMs?: number;
  log?: (msg: string) => void;
}

export interface Gateway {
  port: number;
  verbunden(): string[];
  /** Takes a renewed server certificate for new connections, without a restart. */
  tlsNeuLaden(tls: GatewayOptions['tls']): void;
  close(): Promise<void>;
}

interface Verbindung {
  ws: WebSocket;
  playerId: string;
  zuletzt: number;
  ungueltig: number;
  /** Time of the last ping and the round trip of the last pong (latency, diagnosis). */
  pingAm?: number;
  latenzMs?: number;
  /** A pong came for the last ping; the last 40 pings answered or not (packet loss). */
  pongDa?: boolean;
  pings?: boolean[];
}

/** Share of unanswered pings in percent (from 4 pings on), else undefined. */
export function verlustProzent(pings: readonly boolean[] | undefined): number | undefined {
  if (!pings || pings.length < 4) return undefined;
  const verloren = pings.filter((p) => !p).length;
  return Math.round((verloren / pings.length) * 1000) / 10;
}

function reject(socket: import('node:stream').Duplex, status: number, text: string) {
  socket.write(`HTTP/1.1 ${status} ${text}\r\nConnection: close\r\nContent-Length: 0\r\n\r\n`);
  socket.destroy();
}

export async function startGateway(opts: GatewayOptions): Promise<Gateway> {
  const log = opts.log ?? ((m: string) => console.log(m));
  const timeoutMs = opts.timeoutMs ?? 90_000;
  const verbindungen = new Map<string, Verbindung>();
  const limit = new RateLimiter(opts.anfragenProMinute ?? 600, 60_000);
  // last size warning per player (live data, 0.133.5)
  const liveGemeldet = new Map<string, number>();

  const server: Server = createServer({
    key: opts.tls.key,
    cert: opts.tls.cert,
    ca: opts.tls.ca,
    requestCert: true,
    rejectUnauthorized: true,
    minVersion: 'TLSv1.3',
  });
  /**
   * Player of a TLS connection: valid device certificate with clientAuth, not locked, not
   * replaced, not expired (checked on every connection and every request).
   */
  async function playerAus(tls: TLSSocket): Promise<{ playerId: string } | { status: 401 | 403 }> {
    const cert = tls.authorized ? tls.getPeerX509Certificate() : undefined;
    if (!cert || !(cert.keyUsage ?? []).includes(CLIENT_AUTH_OID)) {
      log('Gateway: Verbindung ohne gültiges Gerätezertifikat abgelehnt');
      return { status: 401 };
    }
    const fingerabdruck = createHash('sha256').update(cert.raw).digest();
    const { rows } = await opts.pool.query<{ player_id: string }>(
      'SELECT player_id FROM gateway_verbinden($1)',
      [fingerabdruck],
    );
    const playerId = rows[0]?.player_id;
    if (!playerId) {
      log(
        `Gateway: Zertifikat ${cert.serialNumber.toLowerCase()} abgelehnt (gesperrt oder unbekannt)`,
      );
      return { status: 403 };
    }
    return { playerId };
  }

  interface ManifestZeile {
    version: string;
    inhalt: string;
    signatur: string;
    zertifikat: string;
    erstellt_am: Date;
  }

  async function manifestVon(playerId: string): Promise<ManifestZeile | undefined> {
    const { rows } = await opts.pool.query<ManifestZeile>(
      'SELECT version, inhalt, signatur, zertifikat, erstellt_am FROM gateway_manifest($1)',
      [playerId],
    );
    return rows[0];
  }

  /**
   * A file of the player's current manifest – a medium or a file of the image update it
   * names – whole or from an offset (resumable).
   */
  async function dateiSenden(
    playerId: string,
    sha256: string,
    range: string | undefined,
    res: import('node:http').ServerResponse,
    kopf: Record<string, string>,
  ): Promise<void> {
    if (!opts.medienRoot) return void res.writeHead(503, kopf).end();
    const { rows } = await opts.pool.query<{ mime: string; groesse: string }>(
      'SELECT mime, groesse::text FROM gateway_datei($1, $2)',
      [playerId, sha256],
    );
    let d = rows[0];
    if (!d) {
      const u = await opts.pool.query<{ groesse: string }>(
        'SELECT groesse::text FROM gateway_update_datei($1, $2)',
        [playerId, sha256],
      );
      if (u.rows[0]) d = { mime: 'application/octet-stream', groesse: u.rows[0].groesse };
    }
    if (!d) return void res.writeHead(404, kopf).end();
    const groesse = Number(d.groesse);
    const basis = {
      ...kopf,
      'Content-Type': d.mime,
      'Accept-Ranges': 'bytes',
      ETag: `"${sha256}"`,
    };
    let start = 0;
    // Only "bytes=<start>-" (continue a download); anything else gets the whole file.
    const m = /^bytes=(\d+)-$/.exec(range ?? '');
    if (m) {
      start = Number(m[1]);
      if (start >= groesse) {
        return void res.writeHead(416, { ...basis, 'Content-Range': `bytes */${groesse}` }).end();
      }
    }
    const strom = createReadStream(dateiPfad(opts.medienRoot, sha256), { start });
    strom.once('error', (err) => {
      log(`Gateway: Datei ${sha256.slice(0, 12)}… nicht lesbar: ${err.message}`);
      if (!res.headersSent) res.writeHead(404, kopf).end();
      else res.destroy();
    });
    strom.once('open', () => {
      res.writeHead(start > 0 ? 206 : 200, {
        ...basis,
        'Content-Length': String(groesse - start),
        ...(start > 0 ? { 'Content-Range': `bytes ${start}-${groesse - 1}/${groesse}` } : {}),
      });
      strom.pipe(res);
    });
  }

  /** Reads a request body up to `max` bytes; null when it is larger. */
  function koerper(req: import('node:http').IncomingMessage, max: number): Promise<Buffer | null> {
    return new Promise((resolve, reject) => {
      const teile: Buffer[] = [];
      let n = 0;
      req.on('data', (c: Buffer) => {
        n += c.length;
        if (n > max) {
          resolve(null);
          req.destroy();
          return;
        }
        teile.push(c);
      });
      req.once('end', () => resolve(Buffer.concat(teile)));
      req.once('error', reject);
    });
  }

  /**
   * Screenshot or logs for a command sent to this player (spec 6.3). Only for a command of
   * that kind that is waiting for its result; JPEG checked by content, logs against the schema.
   */
  async function hochladen(
    pfad: keyof typeof HOCHLADEN,
    req: import('node:http').IncomingMessage,
    res: import('node:http').ServerResponse,
    kopf: Record<string, string>,
  ): Promise<void> {
    if (req.method !== 'POST') return void res.writeHead(405, { ...kopf, Allow: 'POST' }).end();
    const p = await playerAus(req.socket as TLSSocket);
    if ('status' in p) return void res.writeHead(p.status, kopf).end();
    if (!limit.hit(p.playerId)) {
      return void res.writeHead(429, { ...kopf, 'Retry-After': '60' }).end();
    }
    const befehl = z.uuid().safeParse(req.headers['x-befehl']);
    if (!befehl.success) return void res.writeHead(400, kopf).end();
    const max = HOCHLADEN[pfad];
    if (Number(req.headers['content-length'] ?? 0) > max) {
      return void res.writeHead(413, { ...kopf, Connection: 'close' }).end();
    }
    const body = await koerper(req, max);
    if (!body) return void res.writeHead(413, { ...kopf, Connection: 'close' }).end();
    let ok: boolean | undefined;
    if (pfad === '/v1/screenshot') {
      if (body.length < 3 || body[0] !== 0xff || body[1] !== 0xd8 || body[2] !== 0xff) {
        return void res.writeHead(415, kopf).end();
      }
      const r = await opts.pool.query<{ ok: boolean }>(
        'SELECT gateway_screenshot_speichern($1, $2, $3) AS ok',
        [p.playerId, befehl.data, body],
      );
      ok = r.rows[0]?.ok;
    } else {
      let daten: unknown;
      try {
        daten = JSON.parse(body.toString('utf8'));
      } catch {
        return void res.writeHead(400, kopf).end();
      }
      const l = logsSchema.safeParse(daten);
      if (!l.success) return void res.writeHead(400, kopf).end();
      const r = await opts.pool.query<{ ok: boolean }>(
        'SELECT gateway_logs_speichern($1, $2, $3) AS ok',
        [p.playerId, befehl.data, JSON.stringify(l.data.zeilen)],
      );
      ok = r.rows[0]?.ok;
    }
    res.writeHead(ok ? 204 : 409, kopf).end();
  }

  // HTTPS requests of the agent: the signed manifest of its screen and its files (spec 6.5).
  server.on('request', async (req, res) => {
    const kopf = { 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff' };
    try {
      const url = new URL(req.url ?? '/', 'https://gateway');
      if (url.pathname in HOCHLADEN)
        return void (await hochladen(url.pathname as keyof typeof HOCHLADEN, req, res, kopf));
      const datei = DATEI_PFAD.exec(url.pathname)?.[1];
      const live = url.pathname === LIVE_PFAD;
      if (url.pathname !== MANIFEST_PFAD && !datei && !live) {
        return void res.writeHead(404, kopf).end();
      }
      if (req.method !== 'GET') {
        return void res.writeHead(405, { ...kopf, Allow: 'GET' }).end();
      }
      const p = await playerAus(req.socket as TLSSocket);
      if ('status' in p) return void res.writeHead(p.status, kopf).end();
      if (!limit.hit(p.playerId)) {
        return void res.writeHead(429, { ...kopf, 'Retry-After': '60' }).end();
      }
      if (datei) return void (await dateiSenden(p.playerId, datei, req.headers.range, res, kopf));
      if (live) {
        const r = await opts.pool.query<{ quellen: Record<string, unknown> }>(
          'SELECT gateway_live($1) AS quellen',
          [p.playerId],
        );
        const body = JSON.stringify({
          abgerufen_am: new Date().toISOString(),
          quellen: r.rows[0]?.quellen ?? {},
        });
        const warnung = liveGroesseWarnung(
          p.playerId,
          Buffer.byteLength(body),
          Date.now(),
          liveGemeldet,
        );
        if (warnung) opts.log?.(warnung);
        return void res.writeHead(200, { ...kopf, 'Content-Type': 'application/json' }).end(body);
      }
      const m = await manifestVon(p.playerId);
      if (!m) {
        return void res
          .writeHead(404, { ...kopf, 'Content-Type': 'application/json' })
          .end(JSON.stringify({ code: 'kein_manifest' }));
      }
      const etag = `"${m.version}"`;
      if (req.headers['if-none-match'] === etag) {
        return void res.writeHead(304, { ...kopf, ETag: etag }).end();
      }
      res.writeHead(200, { ...kopf, 'Content-Type': 'application/json', ETag: etag }).end(
        JSON.stringify({
          version: m.version,
          erstellt_am: m.erstellt_am.toISOString(),
          inhalt: m.inhalt,
          signatur: m.signatur,
          zertifikat: m.zertifikat,
        }),
      );
    } catch (err) {
      log(`Gateway: Anfrage fehlgeschlagen: ${err instanceof Error ? err.message : String(err)}`);
      if (!res.headersSent) res.writeHead(500, kopf);
      res.end();
    }
  });

  const wss = new WebSocketServer({ noServer: true, maxPayload: MAX_NACHRICHT_BYTES });

  server.on('upgrade', async (req, socket, head) => {
    try {
      const url = new URL(req.url ?? '/', 'https://gateway');
      if (url.pathname !== PFAD) return reject(socket, 404, 'Not Found');
      const p = await playerAus(req.socket as TLSSocket);
      if ('status' in p) {
        return reject(socket, p.status, p.status === 401 ? 'Unauthorized' : 'Forbidden');
      }
      wss.handleUpgrade(req, socket, head, (ws) => verbinden(ws, p.playerId));
    } catch (err) {
      log(`Gateway: Fehler beim Verbinden: ${err instanceof Error ? err.message : String(err)}`);
      reject(socket, 500, 'Internal Server Error');
    }
  });

  function verbinden(ws: WebSocket, playerId: string) {
    const alt = verbindungen.get(playerId);
    if (alt) alt.ws.close(SCHLIESSEN.ersetzt, 'Neue Verbindung');
    const v: Verbindung = { ws, playerId, zuletzt: Date.now(), ungueltig: 0 };
    verbindungen.set(playerId, v);

    ws.on('message', async (data, isBinary) => {
      v.zuletzt = Date.now();
      const n = isBinary ? null : parseEingehend(data.toString());
      if (!n) {
        v.ungueltig += 1;
        if (v.ungueltig >= 5) ws.close(SCHLIESSEN.ungueltig, 'Ungültige Nachrichten');
        return;
      }
      try {
        if (n.typ === 'hello') {
          const r = await opts.pool.query('SELECT gateway_hallo($1, $2, $3, $4) AS ok', [
            playerId,
            n.version,
            n.image,
            n.geraet === undefined ? null : JSON.stringify(n.geraet),
          ]);
          if (!r.rows[0]?.ok) ws.close(SCHLIESSEN.gesperrt, 'Gesperrt');
          else {
            // Tell the player which manifest is current; it fetches it if it differs.
            const m = await manifestVon(playerId);
            if (m && ws.readyState === WebSocket.OPEN) ws.send(manifestNachricht(m.version));
          }
        } else if (n.typ === 'heartbeat') {
          // The latency is measured here (ping/pong), never taken from the player; the clock
          // offset is the player's clock against this server.
          const messwerte = {
            ...n.messwerte,
            ...(v.latenzMs === undefined ? {} : { latenz_ms: v.latenzMs }),
            ...(verlustProzent(v.pings) === undefined
              ? {}
              : { verlust_prozent: verlustProzent(v.pings) }),
            ...(n.messwerte.uhr_ms === undefined
              ? {}
              : { uhr_abweichung_s: uhrAbweichung(n.messwerte.uhr_ms, Date.now(), v.latenzMs) }),
          };
          const r = await opts.pool.query('SELECT gateway_heartbeat($1, $2) AS ok', [
            playerId,
            JSON.stringify(messwerte),
          ]);
          if (!r.rows[0]?.ok) ws.close(SCHLIESSEN.gesperrt, 'Gesperrt');
          // Input of the display (0.110.0): learnt from the first check over RS232.
          const st = n.messwerte.display?.steuerung;
          if (r.rows[0]?.ok && st?.art === 'mdc' && st.eingang) {
            await opts.pool.query('SELECT gateway_display_eingang($1, $2)', [playerId, st.eingang]);
          }
        } else if (n.typ === 'update_stand') {
          const r = await opts.pool.query(
            'SELECT gateway_update_stand($1, $2, $3, $4, $5, $6, $7) AS ok',
            [
              playerId,
              n.version,
              n.zustand,
              n.meldung ?? null,
              n.bytes ?? null,
              n.gesamt ?? null,
              n.art,
            ],
          );
          if (!r.rows[0]?.ok) ws.close(SCHLIESSEN.gesperrt, 'Gesperrt');
        } else {
          await opts.pool.query('SELECT gateway_befehl_ergebnis($1, $2, $3, $4)', [
            n.id,
            playerId,
            n.ok ? 'ok' : 'fehler',
            n.meldung ?? null,
          ]);
        }
      } catch (err) {
        log(
          `Gateway: Nachricht nicht verarbeitet: ${err instanceof Error ? err.message : String(err)}`,
        );
      }
    });
    ws.on('pong', () => {
      if (v.pingAm !== undefined) v.latenzMs = Math.min(Date.now() - v.pingAm, 60_000);
      v.pongDa = true;
    });
    ws.on('close', () => {
      if (verbindungen.get(playerId) === v) verbindungen.delete(playerId);
    });
    ws.on('error', () => undefined);
  }

  // Close silent connections; keep NAT mappings alive with pings.
  const takt = setInterval(
    () => {
      const jetzt = Date.now();
      for (const v of verbindungen.values()) {
        if (jetzt - v.zuletzt > timeoutMs)
          v.ws.close(SCHLIESSEN.zeitueberschreitung, 'Zeitüberschreitung');
        else if (v.ws.readyState === WebSocket.OPEN) {
          // the previous ping is judged when the next one goes out
          if (v.pingAm !== undefined) {
            v.pings = [...(v.pings ?? []), v.pongDa === true].slice(-40);
          }
          v.pongDa = false;
          v.pingAm = jetzt;
          v.ws.ping();
        }
      }
    },
    opts.pingMs ?? Math.min(15_000, timeoutMs / 2),
  );
  takt.unref();

  async function befehlZustellen(befehlId: string) {
    const { rows } = await opts.pool.query<{ befehl_id: string; player_id: string; art: Befehl }>(
      'SELECT befehl_id, player_id, art FROM gateway_befehl_holen($1)',
      [befehlId],
    );
    const b = rows[0];
    const v = b ? verbindungen.get(b.player_id) : undefined;
    if (b && v && v.ws.readyState === WebSocket.OPEN) {
      v.ws.send(commandNachricht(b.befehl_id, b.art));
    } else {
      await opts.pool.query('SELECT gateway_befehl_nicht_zugestellt($1)', [befehlId]);
    }
  }

  /** New manifest version of a screen: tell its player, if connected. */
  async function manifestMelden(bildschirmId: string) {
    const { rows } = await opts.pool.query<{ player_id: string | null }>(
      'SELECT gateway_player_von($1) AS player_id',
      [bildschirmId],
    );
    const playerId = rows[0]?.player_id;
    const v = playerId ? verbindungen.get(playerId) : undefined;
    if (!playerId || !v || v.ws.readyState !== WebSocket.OPEN) return;
    const m = await manifestVon(playerId);
    if (m) v.ws.send(manifestNachricht(m.version));
  }

  // LISTEN for new commands, locks and manifests; reconnects after errors.
  let listen: pg.Client | undefined;
  let beendet = false;
  async function lauschen(): Promise<void> {
    const c = new pg.Client(opts.listen);
    c.on('error', (err) => {
      log(`Gateway: LISTEN-Verbindung unterbrochen: ${err.message}`);
    });
    c.on('end', () => {
      if (!beendet) setTimeout(() => void lauschen().catch(() => undefined), 5_000).unref();
    });
    c.on('notification', (n) => {
      if (!n.payload) return;
      if (n.channel === 'signage_befehle') {
        void befehlZustellen(n.payload).catch((err: unknown) =>
          log(
            `Gateway: Befehl nicht zugestellt: ${err instanceof Error ? err.message : String(err)}`,
          ),
        );
      } else if (n.channel === 'signage_sperren') {
        verbindungen.get(n.payload)?.ws.close(SCHLIESSEN.gesperrt, 'Gesperrt');
      } else if (n.channel === 'signage_manifeste') {
        void manifestMelden(n.payload).catch((err: unknown) =>
          log(
            `Gateway: Manifest nicht gemeldet: ${err instanceof Error ? err.message : String(err)}`,
          ),
        );
      }
    });
    await c.connect();
    await c.query('LISTEN signage_befehle');
    await c.query('LISTEN signage_sperren');
    await c.query('LISTEN signage_manifeste');
    listen = c;
  }
  await lauschen();

  await new Promise<void>((resolve) => server.listen(opts.port, opts.host, resolve));
  const addr = server.address();
  const port = typeof addr === 'object' && addr ? addr.port : opts.port;
  log(`Gateway hört auf Port ${port}`);

  return {
    port,
    verbunden: () => [...verbindungen.keys()],
    tlsNeuLaden: (tls) => {
      server.setSecureContext({ key: tls.key, cert: tls.cert, ca: tls.ca });
    },
    close: async () => {
      beendet = true;
      clearInterval(takt);
      // Announce the restart (1012), so players do not count it as a network break; whoever
      // does not answer within a second is cut off.
      const offen = [...verbindungen.values()];
      for (const v of offen) v.ws.close(SCHLIESSEN.neustart, 'Neustart');
      await new Promise<void>((resolve) => {
        const ende = setTimeout(resolve, 1000);
        const pruefen = () => {
          if (offen.every((v) => v.ws.readyState === WebSocket.CLOSED)) {
            clearTimeout(ende);
            resolve();
          }
        };
        for (const v of offen) v.ws.once('close', pruefen);
        pruefen();
      });
      for (const v of offen) v.ws.terminate();
      wss.close();
      await new Promise<void>((resolve) => server.close(() => resolve()));
      await listen?.end().catch(() => undefined);
    },
  };
}

/** Seconds the player's clock is ahead (+) or behind (−), half the latency taken off. */
export function uhrAbweichung(spielerMs: number, jetztMs: number, latenzMs?: number): number {
  const lauf = (latenzMs ?? 0) / 2;
  return Math.round((spielerMs + lauf - jetztMs) / 100) / 10;
}
