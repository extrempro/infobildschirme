import { kennzahlen, listFlotte } from '#lib/server/flotte.ts';
import { mitKontext, requireRight } from '#lib/server/guard.ts';
import type { PageServerLoad } from './$types';

// Flotte & Diagnose (spec 6.4): technical state of all players, only for the IT.
export const load: PageServerLoad = async ({ locals, url }) => {
  const a = requireRight(locals, 'verwaltung');
  const alle = await mitKontext(a, (c) => listFlotte(c));
  const nurHinweise = url.searchParams.get('filter') === 'hinweise';
  return {
    kennzahlen: kennzahlen(alle),
    nurHinweise,
    player: nurHinweise ? alle.filter((z) => z.hinweise.length > 0) : alle,
  };
};
