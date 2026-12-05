// Player gateway (spec 3.2): WebSocket over TLS with mutual certificate check (mTLS).
// Only players connect, outgoing from their side. The gateway uses only its own database
// functions (gateway_*), never the tables directly.
import { createHash } from 'node:crypto';
import { createServer, type Server } from 'node:https';
import type { TLSSocket } from 'node:tls';
import pg from 'pg';
import { WebSocket, WebSocketServer } from 'ws';
import {
  commandNachricht,
  manifestNachricht,
  MAX_NACHRICHT_BYTES,
  parseEingehend,
  SCHLIESSEN,
  type Befehl,
} from './protocol.ts';

const CLIENT_AUTH_OID = '1.3.6.1.5.5.7.3.2';
export const PFAD = '/v1/verbinden';
export const MANIFEST_PFAD = '/v1/manifest';

export interface GatewayOptions {
  /** Server certificate of the gateway and the CA chain for checking device certificates. */
  tls: { key: string; cert: string; ca: string[] };
  /** Pool with the gateway role (only EXECUTE on gateway_*). */
  pool: pg.Pool;
  /** Connection for LISTEN (commands, locks). */
  listen: pg.ClientConfig;
  port: number;
  host?: string;
  /** Without a message for this long the connection is closed (heartbeat every 30 s). */
  timeoutMs?: number;
  log?: (msg: string) => void;
}

export interface Gateway {
  port: number;
  verbunden(): string[];
  close(): Promise<void>;
}

interface Verbindung {
  ws: WebSocket;
  playerId: string;
  zuletzt: number;
  ungueltig: number;
}

function reject(socket: import('node:stream').Duplex, status: number, text: string) {
  socket.write(`HTTP/1.1 ${status} ${text}\r\nConnection: close\r\nContent-Length: 0\r\n\r\n`);
  socket.destroy();
}

export async function startGateway(opts: GatewayOptions): Promise<Gateway> {
  const log = opts.log ?? ((m: string) => console.log(m));
  const timeoutMs = opts.timeoutMs ?? 90_000;
  const verbindungen = new Map<string, Verbindung>();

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

  // HTTPS requests of the agent: the signed manifest of its screen (spec 6.5).
  server.on('request', async (req, res) => {
    const kopf = { 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff' };
    try {
      const url = new URL(req.url ?? '/', 'https://gateway');
      if (url.pathname !== MANIFEST_PFAD) return void res.writeHead(404, kopf).end();
      if (req.method !== 'GET') {
        return void res.writeHead(405, { ...kopf, Allow: 'GET' }).end();
      }
      const p = await playerAus(req.socket as TLSSocket);
      if ('status' in p) return void res.writeHead(p.status, kopf).end();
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
          const r = await opts.pool.query('SELECT gateway_hallo($1, $2, $3) AS ok', [
            playerId,
            n.version,
            n.image,
          ]);
          if (!r.rows[0]?.ok) ws.close(SCHLIESSEN.gesperrt, 'Gesperrt');
          else {
            // Tell the player which manifest is current; it fetches it if it differs.
            const m = await manifestVon(playerId);
            if (m && ws.readyState === WebSocket.OPEN) ws.send(manifestNachricht(m.version));
          }
        } else if (n.typ === 'heartbeat') {
          const r = await opts.pool.query('SELECT gateway_heartbeat($1, $2) AS ok', [
            playerId,
            JSON.stringify(n.messwerte),
          ]);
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
        else if (v.ws.readyState === WebSocket.OPEN) v.ws.ping();
      }
    },
    Math.min(15_000, timeoutMs / 2),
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
    close: async () => {
      beendet = true;
      clearInterval(takt);
      for (const v of verbindungen.values()) v.ws.terminate();
      wss.close();
      await new Promise<void>((resolve) => server.close(() => resolve()));
      await listen?.end().catch(() => undefined);
    },
  };
}
