import { error } from '@sveltejs/kit';
import { readSetting } from '#lib/server/config.ts';
import { withContext } from '#lib/server/db/context.ts';
import { getPool } from '#lib/server/db/pool.ts';
import { messwerte, tokenPasst } from '#lib/server/messwerte.ts';
import type { RequestHandler } from './$types';

/** Prometheus endpoint (spec 3.1): only with METRICS_TOKEN as bearer token; without, it is off. */
export const GET: RequestHandler = async ({ request }) => {
  const token = readSetting('METRICS_TOKEN');
  if (!token) error(404, 'Nicht gefunden.');
  if (!tokenPasst(request.headers.get('authorization'), token)) error(401, 'Token fehlt.');
  const text = await withContext(getPool(), { bereiche: [], voll: true, standorte: [] }, messwerte);
  return new Response(text, {
    headers: {
      'Content-Type': 'text/plain; version=0.0.4; charset=utf-8',
      'Cache-Control': 'no-store',
    },
  });
};
