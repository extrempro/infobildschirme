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

export interface StundenWert {
  /** Hours since the epoch (unique key). */
  stunde: number;
  /** „11:00“ for the day of `bis`, „10.12. 11:00“ for an earlier day (Europe/Berlin). */
  ab: string;
  mittel: number;
  max: number;
}

const BERLIN_TAG = new Intl.DateTimeFormat('sv-SE', { timeZone: 'Europe/Berlin' });
const BERLIN_UHR = new Intl.DateTimeFormat('de-DE', {
  hour: '2-digit',
  minute: '2-digit',
  timeZone: 'Europe/Berlin',
});
const BERLIN_DATUM = new Intl.DateTimeFormat('de-DE', {
  day: 'numeric',
  month: 'numeric',
  timeZone: 'Europe/Berlin',
});

/**
 * Mean and maximum per hour, newest first (table view of a curve). A 24-hour window holds the
 * same clock hour twice, so the key is the hour itself and earlier days carry their date.
 */
export function stundenWerte(punkte: readonly Stichprobe[], bis: Date): StundenWert[] {
  const gruppen: Record<number, number[]> = {};
  for (const p of punkte) {
    if (p.wert === null) continue;
    const h = Math.floor(new Date(p.zeit).getTime() / 3600_000);
    (gruppen[h] ??= []).push(p.wert);
  }
  const heute = BERLIN_TAG.format(bis);
  return Object.entries(gruppen)
    .map(([h, w]) => [Number(h), w] as const)
    .sort((a, b) => b[0] - a[0])
    .map(([h, w]) => {
      const ab = new Date(h * 3600_000);
      const uhr = BERLIN_UHR.format(ab);
      return {
        stunde: h,
        ab: BERLIN_TAG.format(ab) === heute ? uhr : `${BERLIN_DATUM.format(ab)} ${uhr}`,
        mittel: w.reduce((s, x) => s + x, 0) / w.length,
        max: Math.max(...w),
      };
    });
}

/** Mean and maximum per day (Europe/Berlin), newest first: table of the 7-day view. */
export function tagesWerte(punkte: readonly Stichprobe[]): StundenWert[] {
  const gruppen = new Map<string, { erste: Date; werte: number[] }>();
  for (const p of punkte) {
    if (p.wert === null) continue;
    const zeit = new Date(p.zeit);
    const tag = BERLIN_TAG.format(zeit);
    const g = gruppen.get(tag) ?? { erste: zeit, werte: [] };
    g.werte.push(p.wert);
    gruppen.set(tag, g);
  }
  return [...gruppen.entries()]
    .sort((a, b) => (a[0] < b[0] ? 1 : -1))
    .map(([tag, g]) => ({
      stunde: Number(tag.replaceAll('-', '')),
      ab: BERLIN_DATUM.format(g.erste),
      mittel: g.werte.reduce((s, x) => s + x, 0) / g.werte.length,
      max: Math.max(...g.werte),
    }));
}

/**
 * Share of [ab, bis] with heartbeats: gaps longer than `grenzeMs` between samples, before the
 * first and after the last count as unreachable (the SQL of the fleet does the same).
 * Null if the window is shorter than an hour.
 */
export function verfuegbarkeit(
  zeiten: readonly Date[],
  ab: Date,
  bis: Date,
  grenzeMs = LUECKE_MS,
): number | null {
  if (bis.getTime() - ab.getTime() < 3600_000) return null;
  return anteil(zeiten, ab, bis, grenzeMs);
}

function anteil(zeiten: readonly Date[], ab: Date, bis: Date, grenzeMs = LUECKE_MS): number {
  const gesamt = bis.getTime() - ab.getTime();
  const sortiert = zeiten
    .map((z) => new Date(z).getTime())
    .filter((t) => t > ab.getTime() && t <= bis.getTime())
    .sort((a, b) => a - b);
  let ausfall = 0;
  let vorher = ab.getTime();
  for (const t of [...sortiert, bis.getTime()]) {
    if (t - vorher > grenzeMs) ausfall += t - vorher;
    vorher = t;
  }
  return Math.max(0, Math.min(1, 1 - ausfall / gesamt));
}

export interface Erreichbar {
  /** Start of the slot (hour or day). */
  ab: Date;
  /** Share reachable in the slot (0…1), null before observation began. */
  anteil: number | null;
}

/** Reachability per slot of `slotMs` over [von, bis] (strip in the diagnosis). */
export function erreichbarkeit(
  zeiten: readonly Date[],
  von: Date,
  bis: Date,
  slotMs: number,
  beobachtetAb: Date,
): Erreichbar[] {
  const ergebnis: Erreichbar[] = [];
  for (let t = von.getTime(); t < bis.getTime(); t += slotMs) {
    const ab = new Date(Math.max(t, beobachtetAb.getTime()));
    const ende = new Date(Math.min(t + slotMs, bis.getTime()));
    if (ende.getTime() - ab.getTime() <= 0) {
      ergebnis.push({ ab: new Date(t), anteil: null });
      continue;
    }
    ergebnis.push({ ab: new Date(t), anteil: anteil(zeiten, ab, ende) });
  }
  return ergebnis;
}
