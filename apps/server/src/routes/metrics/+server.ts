import { error } from '@sveltejs/kit';
import { loadBereiche } from '#lib/server/auth/access.ts';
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
  // All areas: row level security shows screens only for areas in the context (without them
  // the counts were always 0 before 0.72.0).
  const pool = getPool();
  const bereiche = (await loadBereiche(pool)).map((b) => b.id);
  const text = await withContext(pool, { bereiche, voll: true, standorte: [] }, messwerte);
  return new Response(text, {
    headers: {
      'Content-Type': 'text/plain; version=0.0.4; charset=utf-8',
      'Cache-Control': 'no-store',
    },
  });
};
