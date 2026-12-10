// Curves of the readings for the diagnosis (spec 6.4): pure functions, used on the server
// and in the page. Samples come every 5 minutes; a longer gap means no heartbeat (offline)
// and breaks the line instead of joining across it.

export interface Stichprobe {
  zeit: Date;
  wert: number | null;
}

export interface Luecke {
  von: Date;
  bis: Date;
}

/** Gap from which two samples are not joined: two missed samples. */
export const LUECKE_MS = 12 * 60_000;

export interface Kurve {
  /** SVG path parts in a 0…breite × 0…hoehe box (one per stretch without a gap). */
  pfade: string[];
  min: number | null;
  max: number | null;
  letzter: number | null;
  /** y of the threshold line or null if outside the shown range. */
  schwelleY: number | null;
  /** Lower and upper end of the y axis. */
  unten: number;
  oben: number;
}

/**
 * Periods without samples longer than `grenzeMs`: between two samples and from the last
 * sample until `bis`. Before the first sample nothing is counted (unknown).
 */
export function luecken(zeiten: readonly Date[], bis: Date, grenzeMs = LUECKE_MS): Luecke[] {
  const sortiert = [...zeiten].sort((a, b) => a.getTime() - b.getTime());
  const ergebnis: Luecke[] = [];
  for (let i = 1; i < sortiert.length; i++) {
    const a = sortiert[i - 1]!;
    const b = sortiert[i]!;
    if (b.getTime() - a.getTime() > grenzeMs) ergebnis.push({ von: a, bis: b });
  }
  const letzter = sortiert.at(-1);
  if (letzter && bis.getTime() - letzter.getTime() > grenzeMs) {
    ergebnis.push({ von: letzter, bis });
  }
  return ergebnis;
}

function runden(n: number): string {
  return String(Math.round(n * 10) / 10);
}

/**
 * Builds the curve of one reading over [von, bis]. The y range covers the values and the
 * threshold (if given) with a small margin, so the threshold line is always visible.
 */
export function kurve(
  punkte: readonly Stichprobe[],
  von: Date,
  bis: Date,
  opts: { breite: number; hoehe: number; schwelle?: number; grenzeMs?: number },
): Kurve {
  const werte = punkte
    .filter((p): p is { zeit: Date; wert: number } => p.wert !== null && Number.isFinite(p.wert))
    .filter((p) => p.zeit >= von && p.zeit <= bis)
    .sort((a, b) => a.zeit.getTime() - b.zeit.getTime());
  const zahlen = werte.map((p) => p.wert);
  const min = zahlen.length ? Math.min(...zahlen) : null;
  const max = zahlen.length ? Math.max(...zahlen) : null;
  const bereich = [...zahlen, ...(opts.schwelle !== undefined ? [opts.schwelle] : [])];
  let unten = bereich.length ? Math.min(...bereich) : 0;
  let oben = bereich.length ? Math.max(...bereich) : 1;
  const rand = Math.max((oben - unten) * 0.1, 1);
  unten -= rand;
  oben += rand;
  const spanne = bis.getTime() - von.getTime() || 1;
  const x = (d: Date) => ((d.getTime() - von.getTime()) / spanne) * opts.breite;
  const y = (w: number) => opts.hoehe - ((w - unten) / (oben - unten)) * opts.hoehe;
  const grenze = opts.grenzeMs ?? LUECKE_MS;

  const pfade: string[] = [];
  let aktuell: string[] = [];
  let vorher: Date | null = null;
  for (const p of werte) {
    if (vorher && p.zeit.getTime() - vorher.getTime() > grenze && aktuell.length) {
      pfade.push(aktuell.join(' '));
      aktuell = [];
    }
    aktuell.push(`${aktuell.length ? 'L' : 'M'}${runden(x(p.zeit))} ${runden(y(p.wert))}`);
    vorher = p.zeit;
  }
  if (aktuell.length) pfade.push(aktuell.join(' '));

  return {
    pfade,
    min,
    max,
    letzter: zahlen.at(-1) ?? null,
    schwelleY: opts.schwelle !== undefined ? Math.round(y(opts.schwelle) * 10) / 10 : null,
    unten,
    oben,
  };
}

/** „2 Tage 3 Std.“, „5 Std. 12 Min.“, „4 Min.“ */
export function dauerText(sekunden: number | null | undefined): string {
  if (sekunden === null || sekunden === undefined || !Number.isFinite(sekunden) || sekunden < 0) {
    return '–';
  }
  const min = Math.floor(sekunden / 60);
  const std = Math.floor(min / 60);
  const tage = Math.floor(std / 24);
  if (tage > 0) return `${tage} ${tage === 1 ? 'Tag' : 'Tage'} ${std % 24} Std.`;
  if (std > 0) return `${std} Std. ${min % 60} Min.`;
  return `${min} Min.`;
}
