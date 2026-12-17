// Invented Spielplan-API for the E2E tests (spec 8.1): same structure as the real one,
// placeholders only. Performances lie in the future relative to the start of the run.
import { readFileSync } from 'node:fs';
import { createServer, type Server } from 'node:http';
import { fileURLToPath } from 'node:url';
import {
  beispielAntwort,
  beispielProduktion,
  beispielTermin,
} from '../../apps/server/src/lib/server/spielplan/beispiel.ts';

const berlin = new Intl.DateTimeFormat('sv-SE', {
  timeZone: 'Europe/Berlin',
  year: 'numeric',
  month: '2-digit',
  day: '2-digit',
  hour: '2-digit',
  minute: '2-digit',
  second: '2-digit',
  hourCycle: 'h23',
});

/** "YYYY-MM-DD HH:MM:SS" in Berlin, n days from now at 19:00. */
function inTagen(n: number, stunde = 19): string {
  const d = new Date(Date.now() + n * 864e5);
  const tag = berlin.format(d).slice(0, 10);
  return `${tag} ${String(stunde).padStart(2, '0')}:00:00`;
}

/** Image of „Produktion X“, served by this API (the worker loads it once). */
const BILD = readFileSync(fileURLToPath(new URL('../fixtures/motiv-a.png', import.meta.url)));

export function antwort(bildUrl = 'https://bilder.example.com/produktion-x.jpg') {
  return beispielAntwort([
    beispielProduktion({
      picture: bildUrl,
      termine: [1, 2, 3].map((n) =>
        beispielTermin({
          auff_nr: String(100 + n),
          start: inTagen(n),
          end: inTagen(n, 22),
          show_in_display_groups:
            n === 1 ? ['Anzeigegruppe 1', 'Anzeigegruppe 2'] : ['Anzeigegruppe 1'],
          status: n === 3 ? 'Ausverkauft' : 'Tickets',
          introductions:
            n === 1 ? [{ start: inTagen(1, 18).replace(':00:00', ':15:00'), description: '' }] : [],
        }),
      ),
    }),
    beispielProduktion({
      title: 'Produktion Y',
      subtitle: 'Sparte B',
      category_name: 'Sparte B',
      picture: '',
      termine: [
        beispielTermin({
          auff_nr: '201',
          start: inTagen(5),
          end: '',
          section: 'sparte B',
          price: { min_price: '0.00', max_price: '' },
        }),
        // Kind of performance that the IT hides in the E2E test (Datenquelle › Terminarten).
        beispielTermin({
          auff_nr: '202',
          start: inTagen(25),
          end: inTagen(25, 22),
          section: 'sparte B',
          performance_type: 'Geschlossene Veranstaltung',
        }),
      ],
    }),
  ]);
}

export async function startSpielplanApi(port: number): Promise<Server> {
  const server = createServer((req, res) => {
    if (req.url === '/bild.png') {
      res.writeHead(200, { 'content-type': 'image/png' }).end(BILD);
      return;
    }
    if (req.url !== '/spielplan' && req.url !== '/spielplan-neu') {
      res.writeHead(404).end();
      return;
    }
    const bild = `http://127.0.0.1:${port}/bild.png`;
    res.writeHead(200, { 'content-type': 'application/json' }).end(JSON.stringify(antwort(bild)));
  });
  await new Promise<void>((resolve) => server.listen(port, '127.0.0.1', resolve));
  return server;
}
