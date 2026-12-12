import { bereicheMit } from '#lib/server/auth/rights.ts';
import { mitInhaltsKontext, requireRight } from '#lib/server/guard.ts';
import { listWegweiser, symbolZustand, wegweiserKuerzel } from '#lib/server/wegweiser.ts';
import type { PageServerLoad } from './$types';

// Inhalte › Wegweiser (from 0.57.0): wayfinding views of the areas.
export const load: PageServerLoad = async ({ locals }) => {
  const a = requireRight(locals, 'inhalte');
  const liste = await mitInhaltsKontext(a, (c) => listWegweiser(c));
  const wegweiser = liste.map((w) => {
    const symbole = w.ebenen.flatMap((e) => e.symbole);
    return {
      id: w.id,
      kuerzel: wegweiserKuerzel(w.nummer),
      name: w.name,
      bereich: w.bereich,
      ebenen: w.ebenen.length,
      symbole: symbole.length,
      aus: symbole.filter((s) => symbolZustand(s) === 'aus').length,
      plan: symbole.filter((s) => symbolZustand(s) === 'plan').length,
      bildschirme: w.bildschirme.map((b) => b.name),
      abweichungen: new Set(w.abweichungen.map((x) => x.bildschirm_id)).size,
    };
  });
  return {
    wegweiser,
    darfAnlegen: bereicheMit(a.zugriff, 'wegweiser').length > 0,
    mehrereBereiche: new Set(wegweiser.map((w) => w.bereich)).size > 1,
  };
};
