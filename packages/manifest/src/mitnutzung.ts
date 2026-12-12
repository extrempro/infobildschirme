// Sharing a screen (from 0.61.0): another area runs one of its playlists on the screen in a
// time window, as every n-th slide between the screen's own slides. The server sends the
// guest playlist in `playlists` and the window in `mitnutzung`; the player mixes the slides
// itself, so the window also works offline.
import { z } from 'zod';
import { kampagnenPlaetze } from './kampagne.ts';
import { ortsZeit } from './wegweiser.ts';

const uhrzeit = z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/);

export const mitnutzungSchema = z.strictObject({
  id: z.uuid(),
  /** Playlist of the sharing area (in `playlists`). */
  playlist: z.uuid(),
  /** Days 1 = Monday … 7 = Sunday */
  tage: z.array(z.int().min(1).max(7)).min(1).max(7),
  von: uhrzeit,
  /** „24:00“ = until midnight */
  bis: z.union([uhrzeit, z.literal('24:00')]),
  /** every n-th slide */
  haeufigkeit: z.union([z.literal(2), z.literal(3), z.literal(5)]),
});
export type Mitnutzung = z.infer<typeof mitnutzungSchema>;

/** Whether the window is open (screen's time zone, start included, end excluded). */
export function mitnutzungAktiv(m: Mitnutzung, jetzt: Date, zeitzone: string): boolean {
  const o = ortsZeit(jetzt, zeitzone);
  return m.tage.includes(o.tag) && m.von <= o.zeit && (m.bis === '24:00' || o.zeit < m.bis);
}

/** At most this many rounds of the own slides, so long guest playlists stay bounded. */
export const MAX_RUNDEN = 50;

/**
 * Mixes guest slides into the own ones: after every (n − 1) own slides one guest slide,
 * spread evenly; the own slides repeat until every guest slide came once. Without own slides
 * the guest slides play alone.
 */
export function gaesteMischen<T>(
  eigene: readonly T[],
  gast: readonly T[],
  haeufigkeit: number,
): T[] {
  if (gast.length === 0) return [...eigene];
  if (eigene.length === 0) return [...gast];
  const plaetze = kampagnenPlaetze(eigene.length, haeufigkeit);
  const runden = Math.min(MAX_RUNDEN, Math.max(1, Math.ceil(gast.length / plaetze.length)));
  const ergebnis: T[] = [];
  let g = 0;
  for (let r = 0; r < runden; r++) {
    eigene.forEach((f, i) => {
      ergebnis.push(f);
      if (plaetze.includes(i)) ergebnis.push(gast[g++ % gast.length]!);
    });
  }
  return ergebnis;
}
