// Logs of a player as text file (spec 6.3): only the IT (right and RLS).
import { error } from '@sveltejs/kit';
import { z } from 'zod';
import { kuerzel } from '#lib/server/bildschirme.ts';
import { letzteLogs, logText } from '#lib/server/flotte.ts';
import { mitKontext, requireRight } from '#lib/server/guard.ts';
import type { RequestHandler } from './$types';

export const GET: RequestHandler = async ({ locals, params }) => {
  const a = requireRight(locals, 'verwaltung');
  if (!z.uuid().safeParse(params.id).success || !z.uuid().safeParse(params.lid).success) {
    error(404, 'Diese Logs gibt es nicht.');
  }
  const r = await mitKontext(a, async (c) => {
    const logs = await letzteLogs(c, params.id, params.lid);
    const n = await c.query<{ nummer: number }>('SELECT nummer FROM bildschirme WHERE id = $1', [
      params.id,
    ]);
    return logs && n.rows[0] ? { logs, nummer: n.rows[0].nummer } : null;
  });
  if (!r) error(404, 'Diese Logs gibt es nicht.');
  const tag = new Intl.DateTimeFormat('sv-SE', {
    timeZone: 'Europe/Berlin',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
  })
    .format(r.logs.zeit)
    .replace(' ', '_')
    .replace(':', '');
  return new Response(`${logText(r.logs.zeilen)}\n`, {
    headers: {
      'content-type': 'text/plain; charset=utf-8',
      'content-disposition': `attachment; filename="logs-${kuerzel(r.nummer)}-${tag}.txt"`,
      'cache-control': 'private, no-store',
      'x-content-type-options': 'nosniff',
    },
  });
};
