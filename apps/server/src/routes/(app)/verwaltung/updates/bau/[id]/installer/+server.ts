// Download of a built installation stick (from 0.84.0): only the IT, only with a login from
// the last 15 minutes (the stick carries the VPN and WLAN keys), only within 24 hours; every
// download is in the audit log.
import { error, redirect } from '@sveltejs/kit';
import { createReadStream } from 'node:fs';
import { Readable } from 'node:stream';
import { z } from 'zod';
import { writeAudit } from '#lib/server/audit.ts';
import { bauEinstellungen, FRISCH_MS, installerFuerDownload } from '#lib/server/bau.ts';
import { handelnd, mitKontext, requireRight } from '#lib/server/guard.ts';
import { clientIp } from '#lib/server/request.ts';
import type { RequestHandler } from './$types';

export const GET: RequestHandler = async (event) => {
  const a = requireRight(event.locals, 'verwaltung');
  const { ausgabe } = bauEinstellungen();
  if (!ausgabe || !z.uuid().safeParse(event.params.id).success) error(404, 'Nicht gefunden.');
  if (Date.now() - a.sitzung.erstelltAm.getTime() >= FRISCH_MS) {
    redirect(303, '/verwaltung/updates?stick=anmelden#bau-titel');
  }
  const d = await mitKontext(a, async (c) => {
    const x = await installerFuerDownload(c, event.params.id, ausgabe);
    if (x) {
      await writeAudit(c, {
        benutzer: handelnd(a),
        modul: 'updates',
        aktion: 'stick_heruntergeladen',
        objekt: x.version,
        ergebnis: 'ok',
        ip: clientIp(event),
      });
    }
    return x;
  });
  if (!d) error(404, 'Den Stick gibt es nicht mehr – nach 24 Stunden wird er gelöscht.');
  return new Response(Readable.toWeb(createReadStream(d.pfad)) as ReadableStream, {
    headers: {
      'Content-Type': 'application/octet-stream',
      'Content-Length': String(d.groesse),
      'Content-Disposition': `attachment; filename="${d.datei}"`,
      'Cache-Control': 'no-store',
    },
  });
};
