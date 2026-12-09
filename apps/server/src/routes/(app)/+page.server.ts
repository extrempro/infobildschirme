import { darf } from '#lib/server/auth/rights.ts';
import { zertifikatsWarnungen } from '#lib/server/ca/stand.ts';
import { mitKontext, requireLogin } from '#lib/server/guard.ts';
import { spielplanStand, standWarnung } from '#lib/server/spielplan/lesen.ts';
import type { PageServerLoad } from './$types';

export const load: PageServerLoad = async ({ locals }) => {
  const a = requireLogin(locals);
  // Only the IT sees the state of the server certificates (spec 3.2).
  const it = darf(a.zugriff, 'verwaltung');
  const zertifikate = it ? await mitKontext(a, zertifikatsWarnungen) : [];
  // Spielplan-API (spec 8.1): failed or missing fetches as a note for the IT.
  const spielplan = it ? standWarnung(await mitKontext(a, spielplanStand)) : null;
  return { zertifikate, spielplan };
};
