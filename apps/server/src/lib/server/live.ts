// Live changes for the admin UI (Server-Sent Events): one LISTEN connection per server
// process fans database notifications out to the open pages. The notifications carry no
// content; every page reads again with its own rights (Row Level Security).
import pg from 'pg';
import { databaseUrl } from './config.ts';

export type Kanal = 'signage_updates_live';
type Hoerer = () => void;

const hoerer = new Map<Kanal, Set<Hoerer>>();
let client: pg.Client | null = null;
let verbindet = false;
let pause = 1000;

function melden(kanal: string) {
  for (const h of hoerer.get(kanal as Kanal) ?? []) {
    try {
      h();
    } catch {
      // a broken page must not stop the others
    }
  }
}

async function verbinden(): Promise<void> {
  if (client || verbindet) return;
  verbindet = true;
  const c = new pg.Client({
    connectionString: databaseUrl('DATABASE'),
    application_name: 'infobildschirme-live',
  });
  c.on('notification', (n) => melden(n.channel));
  c.on('error', (err) => console.error('Live-Verbindung:', err.message));
  c.on('end', () => {
    if (client === c) client = null;
    if ([...hoerer.values()].some((s) => s.size > 0)) {
      setTimeout(() => void verbinden(), pause);
      pause = Math.min(pause * 2, 60_000);
    }
  });
  try {
    await c.connect();
    for (const k of hoerer.keys()) await c.query(`LISTEN ${k}`);
    client = c;
    pause = 1000;
    // Changes while nobody listened: every page reads once.
    for (const k of hoerer.keys()) melden(k);
  } catch (err) {
    console.error('Live-Verbindung nicht aufgebaut:', (err as Error).message);
    await c.end().catch(() => undefined);
    setTimeout(() => void verbinden(), pause);
    pause = Math.min(pause * 2, 60_000);
  } finally {
    verbindet = false;
  }
}

/** Calls `fn` on every notification of the channel until the returned function is called. */
export function abonnieren(kanal: Kanal, fn: Hoerer): () => void {
  let set = hoerer.get(kanal);
  if (!set) {
    set = new Set();
    hoerer.set(kanal, set);
    if (client) void client.query(`LISTEN ${kanal}`).catch(() => undefined);
  }
  set.add(fn);
  void verbinden();
  return () => {
    set.delete(fn);
    if ([...hoerer.values()].every((s) => s.size === 0)) {
      const c = client;
      client = null;
      void c?.end().catch(() => undefined);
    }
  };
}

/**
 * Server-Sent Events: `lesen` is called at once and after every notification (bundled within
 * `buendeln` ms); its result goes out as event „stand“. A comment every 25 s keeps proxies
 * from closing the connection; after `hoechstens` ms the server closes it and the browser
 * reconnects – with a fresh check of the session.
 */
export function ereignisStrom(
  kanal: Kanal,
  lesen: () => Promise<unknown>,
  signal: AbortSignal,
  o: { buendeln?: number; hoechstens?: number } = {},
): Response {
  const buendeln = o.buendeln ?? 500;
  const encoder = new TextEncoder();
  let ende: (() => void) | null = null;
  const stream = new ReadableStream<Uint8Array>({
    start(controller) {
      let zu = false;
      let geplant: ReturnType<typeof setTimeout> | undefined;
      let laeuft = false;
      let nochmal = false;
      const schreiben = (text: string) => {
        if (!zu) controller.enqueue(encoder.encode(text));
      };
      const senden = async () => {
        if (zu) return;
        if (laeuft) {
          nochmal = true;
          return;
        }
        laeuft = true;
        try {
          schreiben(`event: stand\ndata: ${JSON.stringify(await lesen())}\n\n`);
        } catch {
          schreiben('event: fehler\ndata: {}\n\n');
        } finally {
          laeuft = false;
          if (nochmal) {
            nochmal = false;
            void senden();
          }
        }
      };
      const abbestellen = abonnieren(kanal, () => {
        if (geplant) return;
        geplant = setTimeout(() => {
          geplant = undefined;
          void senden();
        }, buendeln);
      });
      const halten = setInterval(() => schreiben(': halten\n\n'), 25_000);
      const schluss = setTimeout(() => ende?.(), o.hoechstens ?? 3_600_000);
      ende = () => {
        if (zu) return;
        zu = true;
        clearTimeout(geplant);
        clearInterval(halten);
        clearTimeout(schluss);
        abbestellen();
        try {
          controller.close();
        } catch {
          // already closed
        }
      };
      signal.addEventListener('abort', () => ende?.());
      schreiben('retry: 3000\n\n');
      void senden();
    },
    cancel() {
      ende?.();
    },
  });
  return new Response(stream, {
    headers: {
      'Content-Type': 'text/event-stream; charset=utf-8',
      'Cache-Control': 'no-store',
      'X-Accel-Buffering': 'no',
    },
  });
}
