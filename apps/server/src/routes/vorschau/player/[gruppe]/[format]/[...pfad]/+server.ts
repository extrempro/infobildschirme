// The player UI inside the admin UI (preview of the time travel, spec 9.1): static files of
// the built UI and the agent's local interface, answered by the server. Only for people with
// the right „Inhalte“, only groups they see (Row Level Security), never an emergency.
import { error, json } from '@sveltejs/kit';
import { readFile } from 'node:fs/promises';
import { extname, resolve, sep } from 'node:path';
import { z } from 'zod';
import { dateiAntwort } from '#lib/server/datei-antwort.ts';
import { mitInhaltsKontext, requireRight } from '#lib/server/guard.ts';
import { dateiPfad, medienPfad } from '#lib/server/medien/ablage.ts';
import { playerWebPfad, vorschauManifest, type Format } from '#lib/server/vorschau.ts';
import type { RequestHandler } from './$types';

/** The frame may only sit in pages of this server; the UI needs nothing from elsewhere. */
const KOPF = {
  'Content-Security-Policy':
    "default-src 'self'; script-src 'self'; style-src 'self'; img-src 'self' data:; media-src 'self'; font-src 'self'; connect-src 'self'; object-src 'none'; base-uri 'self'; form-action 'none'; frame-ancestors 'self'",
  'X-Frame-Options': 'SAMEORIGIN',
};

const TYPEN: Record<string, string> = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.woff2': 'font/woff2',
  '.woff': 'font/woff',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.json': 'application/json',
};

const SHA = /^[0-9a-f]{64}$/;

function pruefen(locals: App.Locals, params: { gruppe: string; format: string }) {
  const a = requireRight(locals, 'inhalte');
  if (!z.uuid().safeParse(params.gruppe).success) error(404, 'Nicht gefunden.');
  if (params.format !== 'quer' && params.format !== 'hoch') error(404, 'Nicht gefunden.');
  return { a, format: params.format as Format };
}

export const GET: RequestHandler = async ({ locals, params, request }) => {
  const { a, format } = pruefen(locals, params);
  const pfad = params.pfad;

  if (pfad === 'api/status') {
    return json(
      {
        zustand: 'bereit',
        neu_laden: 0,
        manifest_version: 'vorschau',
        logo: false,
        agent: 'vorschau',
      },
      { headers: { ...KOPF, 'Cache-Control': 'no-store' } },
    );
  }
  if (pfad === 'api/manifest') {
    const m = await mitInhaltsKontext(a, (c) => vorschauManifest(c, params.gruppe, format));
    if (!m) error(404, 'Nicht gefunden.');
    return json(m, { headers: { ...KOPF, 'Cache-Control': 'no-store' } });
  }
  if (pfad.startsWith('medien/')) {
    const sha = pfad.slice('medien/'.length);
    const root = medienPfad();
    if (!SHA.test(sha) || !root) error(404, 'Nicht gefunden.');
    // Only files of contents the person sees: variants of their media, images of the API.
    const datei = await mitInhaltsKontext(a, async (c) => {
      const r = await c.query<{ sha256: string; mime: string; groesse: string }>(
        `SELECT d.sha256, d.mime, d.groesse::text AS groesse FROM dateien d
          WHERE d.sha256 = $1
            AND (EXISTS (SELECT 1 FROM medien_varianten v WHERE v.sha256 = d.sha256)
                 OR EXISTS (SELECT 1 FROM spielplan_bilder b WHERE d.sha256 IN (b.quer, b.hoch)))`,
        [sha],
      );
      return r.rows[0] ?? null;
    });
    if (!datei) error(404, 'Nicht gefunden.');
    return dateiAntwort(
      dateiPfad(root, datei.sha256),
      { ...datei, groesse: Number(datei.groesse) },
      request,
      KOPF,
    );
  }
  if (pfad.startsWith('api/') || pfad === 'logo') error(404, 'Nicht gefunden.');

  // Static files of the player UI
  const wurzel = playerWebPfad();
  if (!wurzel) error(404, 'Die Vorschau ist auf diesem Server nicht eingerichtet.');
  const ziel = resolve(wurzel, pfad === '' ? 'index.html' : pfad);
  if (!ziel.startsWith(resolve(wurzel) + sep)) error(404, 'Nicht gefunden.');
  const typ = TYPEN[extname(ziel)];
  if (!typ) error(404, 'Nicht gefunden.');
  let inhalt: Buffer;
  try {
    inhalt = await readFile(ziel);
  } catch {
    error(404, 'Nicht gefunden.');
  }
  return new Response(new Uint8Array(inhalt), {
    headers: {
      ...KOPF,
      'Content-Type': typ,
      'Cache-Control': extname(ziel) === '.html' ? 'no-store' : 'private, max-age=3600',
    },
  });
};

/** Life signs of the UI: nothing to do in the preview. */
export const POST: RequestHandler = async ({ locals, params }) => {
  pruefen(locals, params);
  if (params.pfad !== 'api/lebenszeichen') error(404, 'Nicht gefunden.');
  return new Response(null, { status: 204, headers: KOPF });
};
