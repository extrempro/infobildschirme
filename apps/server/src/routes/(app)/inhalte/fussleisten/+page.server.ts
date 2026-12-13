import { inhaltsBereiche } from '#lib/server/auth/rights.ts';
import { mitInhaltsKontext, requireRight } from '#lib/server/guard.ts';
import { listFussleisten, plaetzeText } from '#lib/server/fussleisten.ts';
import type { PageServerLoad } from './$types';

// Inhalte › Fußleisten (from 0.88.0): foot strips of the areas and where they run.
export const load: PageServerLoad = async ({ locals }) => {
  const a = requireRight(locals, 'inhalte');
  const leisten = await mitInhaltsKontext(a, listFussleisten);
  return {
    leisten: leisten.map((f) => ({
      id: f.id,
      kuerzel: f.kuerzel,
      name: f.name,
      bereich: f.bereich,
      plaetze: plaetzeText(f.plaetze),
      playlists: f.playlists.map((p) => p.name),
    })),
    darfAnlegen: inhaltsBereiche(a.zugriff).length > 0,
    mehrereBereiche: new Set(leisten.map((f) => f.bereich)).size > 1,
  };
};
