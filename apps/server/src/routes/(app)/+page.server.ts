import { darf } from '#lib/server/auth/rights.ts';
import { zertifikatsWarnungen } from '#lib/server/ca/stand.ts';
import { kuerzel } from '#lib/server/bildschirme.ts';
import { geraeteMitHinweis } from '#lib/server/geraet.ts';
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
  // Devices (spec 6.1): pairing needed, certificate expired or soon without renewal.
  const geraete = it
    ? (await mitKontext(a, geraeteMitHinweis)).map((g) => ({
        id: g.id,
        name: `${g.name} (${kuerzel(g.nummer)})`,
        grund: g.grund,
        gueltigBis: g.gueltig_bis,
      }))
    : [];
  return { zertifikate, spielplan, geraete };
};
