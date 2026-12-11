import { inhaltsBereiche } from '#lib/server/auth/rights.ts';
import { mitInhaltsKontext, requireRight } from '#lib/server/guard.ts';
import { listPlaylists, playlistKuerzel } from '#lib/server/inhalte.ts';
import { produktionenFuerVorlage } from '#lib/server/spielplan/lesen.ts';
import type { PageServerLoad } from './$types';

export const load: PageServerLoad = async ({ locals, url }) => {
  const a = requireRight(locals, 'inhalte');
  const ids = inhaltsBereiche(a.zugriff);
  const playlists = await mitInhaltsKontext(a, listPlaylists);
  // From the overview: choose the playlist for a new focus slide of this production.
  const f = url.searchParams.get('fokus');
  const fokus = f
    ? ((await mitInhaltsKontext(a, produktionenFuerVorlage)).find((p) => p.id === f) ?? null)
    : null;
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
    fokus: fokus ? { id: fokus.id, titel: fokus.titel } : null,
    bereiche: a.zugriff.bereiche
      .filter((b) => ids.includes(b.id))
      .map((b) => ({ id: b.id, name: b.name })),
  };
};
