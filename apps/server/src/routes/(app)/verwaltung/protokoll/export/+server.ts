// Excel export of the log (spec 12.1); the export is itself in the log.
import { handelnd, mitKontext, requireRight } from '#lib/server/guard.ts';
import { aktionText, detailsText, exportieren, filterAus } from '#lib/server/protokoll.ts';
import { clientIp } from '#lib/server/request.ts';
import { xlsx } from '#lib/server/xlsx.ts';
import type { RequestHandler } from './$types';

const zeit = new Intl.DateTimeFormat('de-DE', {
  day: '2-digit',
  month: '2-digit',
  year: 'numeric',
  hour: '2-digit',
  minute: '2-digit',
  second: '2-digit',
  timeZone: 'Europe/Berlin',
});
const ERGEBNIS = { ok: 'OK', fehler: 'Fehler', abgelehnt: 'Abgelehnt' } as const;

export const GET: RequestHandler = async (event) => {
  const a = requireRight(event.locals, 'verwaltung');
  const f = filterAus(event.url.searchParams);
  const zeilen = await mitKontext(a, (c) => exportieren(c, f, handelnd(a), clientIp(event)));
  const datei = xlsx(
    'Protokoll',
    ['Zeit', 'Person', 'Bereich', 'Aktion', 'Objekt', 'Ergebnis', 'Details', 'IP (gekürzt)'],
    zeilen.map((e) => [
      zeit.format(e.zeit),
      e.anzeigename,
      e.bereich ?? '–',
      aktionText(e.modul, e.aktion),
      e.objekt,
      ERGEBNIS[e.ergebnis],
      detailsText(e.details).join('; '),
      e.ip_gekuerzt,
    ]),
  );
  const tag = new Intl.DateTimeFormat('sv-SE', { timeZone: 'Europe/Berlin' }).format(new Date());
  return new Response(new Uint8Array(datei), {
    headers: {
      'Content-Type': 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
      'Content-Disposition': `attachment; filename="protokoll-${tag}.xlsx"`,
      'Cache-Control': 'no-store',
      'X-Content-Type-Options': 'nosniff',
    },
  });
};
