import { error, json } from '@sveltejs/kit';
import { ROLLEN_NAMEN } from '#lib/server/auth/rights.ts';
import { requireLogin } from '#lib/server/guard.ts';
import { themaMit } from '#lib/server/handbuch.ts';
import type { RequestHandler } from './$types';

// One topic for the help side panel (spec 15.5).
export const GET: RequestHandler = ({ locals, params }) => {
  requireLogin(locals);
  const t = themaMit(params.thema);
  if (!t) error(404, 'Dieses Thema gibt es im Handbuch nicht.');
  return json(
    {
      id: t.id,
      titel: t.titel,
      kurz: t.kurz,
      kapitel: ROLLEN_NAMEN[t.rolle as keyof typeof ROLLEN_NAMEN],
      bloecke: t.bloecke,
      seite: t.seite,
    },
    { headers: { 'cache-control': 'private, max-age=300' } },
  );
};
