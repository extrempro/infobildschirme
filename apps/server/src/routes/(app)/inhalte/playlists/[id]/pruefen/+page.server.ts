import { error } from '@sveltejs/kit';
import { z } from 'zod';
import { mitInhaltsKontext, requireRight } from '#lib/server/guard.ts';
import { getPlaylist, playlistKuerzel } from '#lib/server/inhalte.ts';
import { playlistPruefen } from '#lib/server/playlist-pruefung.ts';
import { playerWebPfad } from '#lib/server/vorschau.ts';
import { vorlagenHinweise, vorlagenZeilen } from '#lib/server/vorlagen-pruefung.ts';
import type { PageServerLoad } from './$types';

// Playlist assistant, step 4 „Prüfen“ (spec 7.2): summary, hints, preview landscape/portrait.
export const load: PageServerLoad = async ({ locals, params, url }) => {
  const a = requireRight(locals, 'inhalte');
  if (!z.uuid().safeParse(params.id).success) error(404, 'Diese Playlist gibt es nicht.');
  const { p, bildschirme, vorlagen } = await mitInhaltsKontext(a, async (c) => {
    const p = await getPlaylist(c, params.id);
    const b = await c.query<{ name: string; kuerzel: string; ausrichtung: 'quer' | 'hoch' }>(
      `SELECT DISTINCT s.nummer, s.name, 'S-' || lpad(s.nummer::text, 2, '0') AS kuerzel, s.ausrichtung
         FROM bildschirme s JOIN zeitplan_eintraege z ON z.gruppe_id = s.gruppe_id
        WHERE z.playlist_id = $1 AND s.ausgemustert_am IS NULL
        ORDER BY s.nummer`,
      [params.id],
    );
    return {
      p,
      bildschirme: b.rows,
      vorlagen: vorlagenHinweise(await vorlagenZeilen(c, [params.id])),
    };
  });
  if (!p) error(404, 'Diese Playlist gibt es nicht.');
  const formate = (['quer', 'hoch'] as const).filter(
    (f) => p.ausrichtung === 'beides' || p.ausrichtung === f,
  );
  return {
    playlist: {
      id: p.id,
      kuerzel: playlistKuerzel(p.nummer),
      name: p.name,
      ausrichtung: p.ausrichtung,
      folien: p.folienliste.length,
      dauer_ms: p.dauer_ms,
      eintraege: p.eintraege,
    },
    hinweise: [
      ...playlistPruefen({
        name: p.name,
        ausrichtung: p.ausrichtung,
        folien: p.folienliste.map((f) => ({
          art: f.art,
          status: f.status ?? 'fertig',
          querformat: f.querformat,
          hochformat: f.hochformat,
        })),
        zuweisungen: p.eintraege.length,
        bildschirme,
      }),
      ...vorlagen.map((v) => ({ schwere: v.schwere, text: v.text })),
    ],
    formate: playerWebPfad() !== null ? formate : [],
    zugewiesen: Number(url.searchParams.get('zugewiesen') ?? 0) || 0,
  };
};
