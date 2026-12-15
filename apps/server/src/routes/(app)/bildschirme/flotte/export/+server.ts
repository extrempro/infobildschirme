// Excel export of the fleet (spec 13: exports as Excel). The export itself is logged.
import { writeAudit } from '#lib/server/audit.ts';
import { geraetName, listFlotte, SYNC_TEXT } from '#lib/server/flotte.ts';
import { handelnd, mitKontext, requireRight } from '#lib/server/guard.ts';
import { clientIp } from '#lib/server/request.ts';
import { xlsx } from '#lib/server/xlsx.ts';
import type { RequestHandler } from './$types';

const datumZeit = new Intl.DateTimeFormat('de-DE', {
  day: '2-digit',
  month: '2-digit',
  year: 'numeric',
  hour: '2-digit',
  minute: '2-digit',
  timeZone: 'Europe/Berlin',
});

export const GET: RequestHandler = async (event) => {
  const a = requireRight(event.locals, 'verwaltung');
  const zeilen = await mitKontext(a, async (c) => {
    const z = await listFlotte(c);
    await writeAudit(c, {
      benutzer: handelnd(a),
      modul: 'bildschirme',
      aktion: 'flotte_exportiert',
      ergebnis: 'ok',
      details: { anzahl: z.length },
      ip: clientIp(event),
    });
    return z;
  });
  const runden = (n: number | null) => (n === null ? null : Math.round(n * 10) / 10);
  const datei = xlsx(
    'Flotte',
    [
      'Kürzel',
      'Bildschirm',
      'Bereich',
      'Gruppe',
      'Standort',
      'Status',
      'Gerät',
      'BIOS',
      'Version',
      'Ring',
      'Laufzeit (Std.)',
      'Temperatur (°C)',
      'Speicher belegt (%)',
      'Signal (dBm)',
      'Verbindung',
      'Latenz (ms)',
      'Inhalte',
      'Letzte Meldung',
      'Hinweise',
    ],
    zeilen.map((z) => [
      z.kuerzel,
      z.name,
      z.bereich,
      z.gruppe,
      z.standort,
      z.statusText,
      geraetName(z.geraet),
      z.geraet?.bios ?? null,
      z.version,
      z.ring,
      z.laufzeitS === null ? null : Math.round((z.laufzeitS / 3600) * 10) / 10,
      runden(z.temperatur),
      runden(z.speicher),
      z.signal,
      z.verbindung,
      z.latenzMs === null ? null : Math.round(z.latenzMs),
      SYNC_TEXT[z.sync],
      z.letzteMeldung ? datumZeit.format(z.letzteMeldung) : null,
      z.hinweise.join(', '),
    ]),
  );
  const tag = new Intl.DateTimeFormat('sv-SE', { timeZone: 'Europe/Berlin' }).format(new Date());
  return new Response(new Uint8Array(datei), {
    headers: {
      'content-type': 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
      'content-disposition': `attachment; filename="flotte-${tag}.xlsx"`,
      'cache-control': 'no-store',
    },
  });
};
