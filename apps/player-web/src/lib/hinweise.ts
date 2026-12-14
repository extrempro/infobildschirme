// Notes (spec 7.4, from 0.98.0): the player decides by its own clock which notes run – also
// offline. A band runs above the foot strip over every slide; a note of art „folie“ becomes a
// slide of its own after every HINWEIS_ABSTAND slides of whatever playlist runs.
import {
  HINWEIS_ABSTAND,
  HINWEIS_DAUER_MS,
  type Folie,
  type Hinweis,
  type HinweisFolie,
  type Manifest,
} from '@infobildschirme/manifest';

/** Whether a note runs at `jetzt` (from `ab` up to, not including, `bis`). */
export function hinweisAktiv(h: { ab: string; bis: string }, jetzt: Date): boolean {
  const t = jetzt.getTime();
  return Date.parse(h.ab) <= t && t < Date.parse(h.bis);
}

/** Bands running now, in the order of the manifest. */
export function bandHinweise(m: Manifest, jetzt: Date): Hinweis[] {
  return (m.hinweise ?? []).filter((h) => h.art === 'band' && hinweisAktiv(h, jetzt));
}

export function alsFolie(h: Hinweis): HinweisFolie {
  return {
    id: h.id,
    art: 'vorlage',
    vorlage: 'hinweis',
    dauer_ms: HINWEIS_DAUER_MS,
    titel: h.titel,
    text: h.text,
    symbol: h.symbol,
    ab: h.ab,
    bis: h.bis,
  };
}

export interface Reihe {
  folien: Folie[];
  /** Position of each slide in the playlist; -1 for a note. */
  herkunft: number[];
}

/**
 * The playlist's slides with the notes of art „folie“ put in: one after every
 * HINWEIS_ABSTAND slides and after the last, taking turns; notes left over follow at the end.
 * All notes are put in – one that does not run now is skipped like any slide with nothing to
 * show, so the order stays the same all day (and the same on every screen of the group).
 */
export function mitHinweisen(folien: readonly Folie[], hinweise: readonly Hinweis[] = []): Reihe {
  const notizen = hinweise.filter((h) => h.art === 'folie').map(alsFolie);
  if (notizen.length === 0 || folien.length === 0) {
    return { folien: [...folien], herkunft: folien.map((_, i) => i) };
  }
  const reihe: Reihe = { folien: [], herkunft: [] };
  let k = 0;
  folien.forEach((f, i) => {
    reihe.folien.push(f);
    reihe.herkunft.push(i);
    if ((i + 1) % HINWEIS_ABSTAND === 0 || i === folien.length - 1) {
      reihe.folien.push(notizen[k % notizen.length]!);
      reihe.herkunft.push(-1);
      k += 1;
    }
  });
  for (; k < notizen.length; k++) {
    reihe.folien.push(notizen[k]!);
    reihe.herkunft.push(-1);
  }
  return reihe;
}
