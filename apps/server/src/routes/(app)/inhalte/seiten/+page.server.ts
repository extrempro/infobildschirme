import { bereicheMit } from '#lib/server/auth/rights.ts';
import { mitInhaltsKontext, requireRight } from '#lib/server/guard.ts';
import {
  fassungsHinweise,
  listSeiten,
  RASTER_TEXT,
  seitenKuerzel,
  zonenText,
} from '#lib/server/seiten.ts';
import type { PageServerLoad } from './$types';

// Inhalte › Seiten (from 0.54.0): the collection of pages with zones of the areas.
export const load: PageServerLoad = async ({ locals }) => {
  const a = requireRight(locals, 'inhalte');
  const ids = bereicheMit(a.zugriff, 'seiten');
  const seiten = await mitInhaltsKontext(a, async (c) => {
    const liste = await listSeiten(c);
    const namen = new Map(
      (
        await c.query<{ id: string; name: string }>(
          `SELECT id, name FROM medien WHERE id = ANY ($1::uuid[])`,
          [liste.flatMap((s) => s.zonen.flatMap((z) => (z.art === 'medium' ? [z.medium] : [])))],
        )
      ).rows.map((m) => [m.id, m.name]),
    );
    return Promise.all(
      liste.map(async (s) => ({
        id: s.id,
        kuerzel: seitenKuerzel(s.nummer),
        name: s.name,
        bereich: s.bereich,
        raster: s.raster,
        rasterText: RASTER_TEXT[s.raster],
        zonen: zonenText(s.zonen, namen),
        dauer_s: Math.round(s.dauer_ms / 1000),
        playlists: s.playlists,
        hinweise: await fassungsHinweise(c, s),
      })),
    );
  });
  return {
    seiten,
    darfAnlegen: ids.length > 0,
    mehrereBereiche: new Set(seiten.map((s) => s.bereich)).size > 1,
  };
};
