// Length of foot texts (from 0.89.0): one estimate shared by the editor (live), the server
// (saving is refused when a text does not fit) and the player (time of a running text). Texts
// never wrap: they get smaller in three steps down to the minimum size for the reading
// distance; longer ones may run where the foot strip allows it, otherwise they do not fit.

export type FussFormat = 'quer' | 'hoch';

/** Text size per step in design pixels (1080 px short edge). */
export const FUSS_SCHRIFT: Record<FussFormat, readonly [number, number, number]> = {
  quer: [32, 28, 25],
  hoch: [30, 26, 23],
};

/**
 * Room for a text in design pixels: the whole strip less clock and counter, or a place (the
 * place with the texts takes half the strip, the others a quarter each), less the counter.
 * Measured on the player (0.89.0).
 */
export const FUSS_RAUM: Record<FussFormat, { ganz: number; platz: number }> = {
  quer: { ganz: 1540, platz: 820 },
  hoch: { ganz: 780, platz: 430 },
};

/** Speed of a running text, design pixels per second; holds before and after. */
export const LAUF_PX_S = 120;
export const LAUF_HALTEN_S = 3;
const LAUF_ZURUECK_S = 0.5;

/** Width of one character in em (sans-serif, semibold), coarse classes. */
function zeichenBreite(c: string): number {
  if (/[iljI.,:;!|'’‚`]/.test(c)) return 0.3;
  if (c === ' ') return 0.28;
  if (/[frt()\-–/]/.test(c)) return 0.4;
  if (/[mwMW@]/.test(c)) return 0.88;
  if (/[0-9]/.test(c)) return 0.6;
  if (/[A-ZÄÖÜ]/.test(c)) return 0.7;
  return 0.57;
}

/**
 * Estimated width of a text with its symbol, in em. Calibrated against the screen font so it
 * errs slightly on the long side: a text the editor lets through always fits on the screen.
 */
export function textBreiteEm(text: string, symbol: boolean): number {
  let em = 0;
  for (const c of text) em += zeichenBreite(c);
  return em * 0.93 + (symbol ? 1.65 : 0);
}

export type FussTextPruefung =
  | { art: 'passt'; stufe: 0 | 1 | 2 }
  | { art: 'lauf'; laufzeit_s: number }
  | { art: 'zu'; zuviel: number };

/**
 * Does a text fit? „wichtig“ always takes the whole strip and never runs. `zuviel` is the
 * rough number of characters to cut.
 */
export function fussTextPruefen(
  t: { text: string; symbol: string | null; wichtig: boolean },
  o: { format: FussFormat; ganz: boolean; lauftext: boolean },
): FussTextPruefung {
  const raum = FUSS_RAUM[o.format][o.ganz || t.wichtig ? 'ganz' : 'platz'];
  const em = textBreiteEm(t.text, t.symbol !== null) * (t.wichtig ? 1.04 : 1);
  const stufen = FUSS_SCHRIFT[o.format];
  for (const [i, px] of stufen.entries()) {
    if (em * px <= raum) return { art: 'passt', stufe: i as 0 | 1 | 2 };
  }
  const breit = em * stufen[2];
  if (o.lauftext && !t.wichtig && breit <= 2 * raum) {
    const laufzeit_s = LAUF_HALTEN_S * 2 + (breit - raum) / LAUF_PX_S + LAUF_ZURUECK_S;
    return { art: 'lauf', laufzeit_s: Math.ceil(laufzeit_s) };
  }
  const grenze = o.lauftext && !t.wichtig ? 2 * raum : raum;
  return { art: 'zu', zuviel: Math.max(1, Math.ceil((breit - grenze) / (0.57 * stufen[2]))) };
}

/** Text for the editor: „passt“, „passt in kleinerer Schrift (Stufe 2 von 3)“ … */
export function fussPruefungText(p: FussTextPruefung): string {
  if (p.art === 'passt') {
    return p.stufe === 0 ? 'passt' : `passt in kleinerer Schrift (Stufe ${p.stufe + 1} von 3)`;
  }
  if (p.art === 'lauf') return 'läuft (zu lang für eine Zeile)';
  return p.zuviel === 1 ? 'etwa 1 Zeichen zu lang' : `etwa ${p.zuviel} Zeichen zu lang`;
}
