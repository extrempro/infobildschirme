import { darf } from '#lib/server/auth/rights.ts';
import { zertifikatsWarnungen } from '#lib/server/ca/stand.ts';
import { mitKontext, requireLogin } from '#lib/server/guard.ts';
import type { PageServerLoad } from './$types';

export const load: PageServerLoad = async ({ locals }) => {
  const a = requireLogin(locals);
  // Only the IT sees the state of the server certificates (spec 3.2).
  const zertifikate = darf(a.zugriff, 'verwaltung')
    ? await mitKontext(a, zertifikatsWarnungen)
    : [];
  return { zertifikate };
};
