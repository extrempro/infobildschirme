// Screenshot of a player (spec 6.3): only the IT (right and RLS), never cached.
import { error } from '@sveltejs/kit';
import { z } from 'zod';
import { screenshotDaten } from '#lib/server/flotte.ts';
import { mitKontext, requireRight } from '#lib/server/guard.ts';
import type { RequestHandler } from './$types';

export const GET: RequestHandler = async ({ locals, params }) => {
  const a = requireRight(locals, 'verwaltung');
  if (!z.uuid().safeParse(params.id).success || !z.uuid().safeParse(params.sid).success) {
    error(404, 'Diesen Screenshot gibt es nicht.');
  }
  const s = await mitKontext(a, (c) => screenshotDaten(c, params.id, params.sid));
  if (!s) error(404, 'Diesen Screenshot gibt es nicht.');
  return new Response(new Uint8Array(s.daten), {
    headers: {
      'content-type': 'image/jpeg',
      'content-disposition': 'inline',
      'cache-control': 'private, no-store',
      'x-content-type-options': 'nosniff',
    },
  });
};
