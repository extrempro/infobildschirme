// The player UI inside the admin UI (previews of the time travel and of the playlist
// assistant, spec 9.1, 7.2, and of one screen in the large view, spec 6.4): static files of
// the built UI and the agent's local interface, answered by the server. Contents previews:
// only with the right „Inhalte“, only contents the person sees (Row Level Security), never an
// emergency. Screen preview: the screen's current manifest, files only from it.
import { error, json } from '@sveltejs/kit';
import { readFile } from 'node:fs/promises';
import { extname, resolve, sep } from 'node:path';
import { z } from 'zod';
import type { Manifest } from '@infobildschirme/manifest';
import type { RequestEvent } from '@sveltejs/kit';
import type { PoolClient } from 'pg';
import { dateiAntwort } from './datei-antwort.ts';
import { mitInhaltsKontext, mitKontext, requireRight, type Angemeldet } from './guard.ts';
import { dateiPfad, medienPfad } from './medien/ablage.ts';
import { playerWebPfad, type Format } from './vorschau.ts';
import { liveFuer, zabbixQuellenIm } from './live-daten.ts';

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

/** Manifest of the preview for an object (group or playlist); null if not visible. */
export type VorschauQuelle = (
  c: PoolClient,
  id: string,
  format: Format,
) => Promise<Manifest | null>;

interface DateiZeile {
  sha256: string;
  mime: string;
  groesse: string;
}

/** Who may open a preview and which files it may load. */
export interface VorschauZugang {
  recht: 'inhalte' | 'bildschirme';
  /** File for the preview of the object `id`; null if it does not belong to it. */
  datei: (c: PoolClient, sha: string, id: string) => Promise<DateiZeile | null>;
  /** Version of the manifest, so the UI reloads it on a change; missing = fixed. */
  version?: (c: PoolClient, id: string) => Promise<string | null>;
}

/**
 * Contents previews: variants of the person's media, images of the API, fonts and logo of the
 * look.
 */
export const INHALTE: VorschauZugang = {
  recht: 'inhalte',
  datei: async (c, sha) =>
    (
      await c.query<DateiZeile>(
        `SELECT d.sha256, d.mime, d.groesse::text AS groesse FROM dateien d
          WHERE d.sha256 = $1
            AND (EXISTS (SELECT 1 FROM medien_varianten v WHERE v.sha256 = d.sha256)
                 OR EXISTS (SELECT 1 FROM spielplan_bilder b WHERE d.sha256 IN (b.quer, b.hoch))
                 OR EXISTS (SELECT 1 FROM einstellungen e WHERE e.schluessel = 'darstellung'
                             AND d.sha256 IN (e.wert -> 'schriften' ->> 'titel',
                                              e.wert -> 'schriften' ->> 'text',
                                              e.wert -> 'logo' ->> 'datei')))`,
        [sha],
      )
    ).rows[0] ?? null,
};

/** One screen: files listed in its current manifest (visible with the screen, RLS). */
export const BILDSCHIRM: VorschauZugang = {
  recht: 'bildschirme',
  datei: async (c, sha, id) =>
    (
      await c.query<DateiZeile>(
        `SELECT d.sha256, d.mime, d.groesse::text AS groesse FROM dateien d
          WHERE d.sha256 = $1
            AND EXISTS (SELECT 1 FROM manifeste m WHERE m.bildschirm_id = $2
                          AND m.inhalt::jsonb -> 'dateien' @> jsonb_build_array(jsonb_build_object('sha256', $1::text)))`,
        [sha, id],
      )
    ).rows[0] ?? null,
  version: async (c, id) =>
    (
      await c.query<{ version: string }>('SELECT version FROM manifeste WHERE bildschirm_id = $1', [
        id,
      ])
    ).rows[0]?.version ?? null,
};

function imKontext<T>(
  zugang: VorschauZugang,
  a: Angemeldet,
  fn: (c: PoolClient) => Promise<T>,
): Promise<T> {
  return zugang.recht === 'inhalte' ? mitInhaltsKontext(a, fn) : mitKontext(a, fn);
}

interface Parameter {
  id: string;
  format: string;
  pfad: string;
}

function pruefen(locals: App.Locals, params: Parameter, zugang: VorschauZugang) {
  const a = requireRight(locals, zugang.recht);
  if (!z.uuid().safeParse(params.id).success) error(404, 'Nicht gefunden.');
  if (params.format !== 'quer' && params.format !== 'hoch') error(404, 'Nicht gefunden.');
  return { a, format: params.format as Format };
}

/** GET below /vorschau/<art>/<id>/<format>/: UI files and the agent's local interface. */
export async function vorschauGet(
  { locals, request }: Pick<RequestEvent, 'locals' | 'request'>,
  params: Parameter,
  quelle: VorschauQuelle,
  zugang: VorschauZugang = INHALTE,
): Promise<Response> {
  const { a, format } = pruefen(locals, params, zugang);
  const pfad = params.pfad;

  if (pfad === 'api/status') {
    const version = zugang.version
      ? await imKontext(zugang, a, (c) => zugang.version!(c, params.id))
      : null;
    return json(
      {
        zustand: 'bereit',
        neu_laden: 0,
        manifest_version: version ?? 'vorschau',
        logo: false,
        agent: 'vorschau',
      },
      { headers: { ...KOPF, 'Cache-Control': 'no-store' } },
    );
  }
  if (pfad === 'api/manifest') {
    const m = await imKontext(zugang, a, (c) => quelle(c, params.id, format));
    if (!m) error(404, 'Nicht gefunden.');
    return json(m, { headers: { ...KOPF, 'Cache-Control': 'no-store' } });
  }
  if (pfad === 'api/live') {
    const live = await imKontext(zugang, a, async (c) => {
      const m = await quelle(c, params.id, format);
      return m ? liveFuer(c, zabbixQuellenIm(m)) : null;
    });
    if (!live) error(404, 'Nicht gefunden.');
    return json(live, { headers: { ...KOPF, 'Cache-Control': 'no-store' } });
  }
  if (pfad.startsWith('medien/')) {
    const sha = pfad.slice('medien/'.length);
    const root = medienPfad();
    if (!SHA.test(sha) || !root) error(404, 'Nicht gefunden.');
    const datei = await imKontext(zugang, a, (c) => zugang.datei(c, sha, params.id));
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
}

/** Life signs of the UI: nothing to do in the preview. */
export async function vorschauPost(
  { locals }: Pick<RequestEvent, 'locals'>,
  params: Parameter,
  zugang: VorschauZugang = INHALTE,
): Promise<Response> {
  pruefen(locals, params, zugang);
  if (params.pfad !== 'api/lebenszeichen') error(404, 'Nicht gefunden.');
  return new Response(null, { status: 204, headers: KOPF });
}
