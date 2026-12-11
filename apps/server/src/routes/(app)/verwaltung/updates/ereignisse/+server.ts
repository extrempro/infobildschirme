// Live state of „Verwaltung › Updates“ (Server-Sent Events, spec 6.6): packages, releases and
// the state of every screen, sent again after every change.
import { mitKontext, requireRight } from '#lib/server/guard.ts';
import { ereignisStrom } from '#lib/server/live.ts';
import { updatesSeite } from '#lib/server/update/seite.ts';
import type { RequestHandler } from './$types';

export const GET: RequestHandler = ({ locals, request }) => {
  const a = requireRight(locals, 'verwaltung');
  return ereignisStrom(
    'signage_updates_live',
    () => mitKontext(a, (c) => updatesSeite(c)),
    request.signal,
    // reconnects every 10 minutes and so checks the session again
    { hoechstens: 600_000 },
  );
};
