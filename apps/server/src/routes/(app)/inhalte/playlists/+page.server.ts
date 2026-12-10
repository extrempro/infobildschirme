import { inhaltsBereiche } from '#lib/server/auth/rights.ts';
import { mitInhaltsKontext, requireRight } from '#lib/server/guard.ts';
import { listPlaylists, playlistKuerzel } from '#lib/server/inhalte.ts';
import type { PageServerLoad } from './$types';

export const load: PageServerLoad = async ({ locals }) => {
  const a = requireRight(locals, 'inhalte');
  const ids = inhaltsBereiche(a.zugriff);
  const playlists = await mitInhaltsKontext(a, listPlaylists);
  return {
    playlists: playlists.map((p) => ({
      id: p.id,
      kuerzel: playlistKuerzel(p.nummer),
      name: p.name,
      ausrichtung: p.ausrichtung,
      bereich: p.bereich,
      folien: p.folien,
      dauer_ms: p.dauer_ms,
      zuweisungen: p.zuweisungen,
    })),
    bereiche: a.zugriff.bereiche
      .filter((b) => ids.includes(b.id))
      .map((b) => ({ id: b.id, name: b.name })),
  };
};
