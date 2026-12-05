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
  MAX_NACHRICHT_BYTES,
  parseEingehend,
  SCHLIESSEN,
  type Befehl,
} from './protocol.ts';

const CLIENT_AUTH_OID = '1.3.6.1.5.5.7.3.2';
export const PFAD = '/v1/verbinden';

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
  server.on('request', (_req, res) => {
    res.writeHead(404).end();
  });

  const wss = new WebSocketServer({ noServer: true, maxPayload: MAX_NACHRICHT_BYTES });

  server.on('upgrade', async (req, socket, head) => {
    try {
      const url = new URL(req.url ?? '/', 'https://gateway');
      if (url.pathname !== PFAD) return reject(socket, 404, 'Not Found');
      const tls = req.socket as TLSSocket;
      const cert = tls.authorized ? tls.getPeerX509Certificate() : undefined;
      if (!cert || !(cert.keyUsage ?? []).includes(CLIENT_AUTH_OID)) {
        log('Gateway: Verbindung ohne gültiges Gerätezertifikat abgelehnt');
        return reject(socket, 401, 'Unauthorized');
      }
      const fingerabdruck = createHash('sha256').update(cert.raw).digest();
      // Lock list, expiry and replacement are checked on every connection.
      const { rows } = await opts.pool.query<{ player_id: string }>(
        'SELECT player_id FROM gateway_verbinden($1)',
        [fingerabdruck],
      );
      const playerId = rows[0]?.player_id;
      if (!playerId) {
        log(
          `Gateway: Zertifikat ${cert.serialNumber.toLowerCase()} abgelehnt (gesperrt oder unbekannt)`,
        );
        return reject(socket, 403, 'Forbidden');
      }
      wss.handleUpgrade(req, socket, head, (ws) => verbinden(ws, playerId));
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

  // LISTEN for new commands and locks; reconnects after errors.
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
      }
    });
    await c.connect();
    await c.query('LISTEN signage_befehle');
    await c.query('LISTEN signage_sperren');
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
