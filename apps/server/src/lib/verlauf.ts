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
  /** The samples with their position (hover and keyboard). */
  punkte: { zeit: Date; wert: number; x: number; y: number }[];
  /** Round values of the y axis with their position. */
  striche: { wert: number; y: number }[];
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
  opts: {
    breite: number;
    hoehe: number;
    schwelle?: number;
    grenzeMs?: number;
    /** Fixed scale, e.g. 0…100 for percentages. */
    bereich?: [number, number];
  },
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
  // never below 0 for readings that cannot be negative (counts, ms): no „-5 Abbrüche“ (0.133.7)
  unten = unten >= 0 ? Math.max(0, unten - rand) : unten - rand;
  oben += rand;
  if (opts.bereich) {
    unten = Math.min(opts.bereich[0], unten + rand);
    oben = Math.max(opts.bereich[1], oben - rand);
  } else {
    // scale on round numbers, so the axis labels are readable
    const t = schoeneStriche(unten, oben);
    unten = t[0]!;
    oben = t.at(-1)!;
  }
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
    punkte: werte.map((p) => ({
      zeit: p.zeit,
      wert: p.wert,
      x: zehntel(x(p.zeit)),
      y: zehntel(y(p.wert)),
    })),
    striche: schoeneStriche(unten, oben).map((w) => ({ wert: w, y: zehntel(y(w)) })),
    min,
    max,
    letzter: zahlen.at(-1) ?? null,
    schwelleY: opts.schwelle !== undefined ? Math.round(y(opts.schwelle) * 10) / 10 : null,
    unten,
    oben,
  };
}

const zehntel = (n: number) => Math.round(n * 10) / 10;

/**
 * Round tick values covering [unten, oben] with about `anzahl` steps (1, 2, 2,5 or 5 times a
 * power of ten), for the y axis of a curve.
 */
export function schoeneStriche(unten: number, oben: number, anzahl = 4): number[] {
  if (!Number.isFinite(unten) || !Number.isFinite(oben) || oben <= unten) return [unten, oben];
  const roh = (oben - unten) / anzahl;
  const zehner = 10 ** Math.floor(Math.log10(roh));
  const schritt = [1, 2, 2.5, 5, 10].map((f) => f * zehner).find((s) => s >= roh) ?? 10 * zehner;
  const start = Math.floor(unten / schritt) * schritt;
  const striche: number[] = [];
  for (let w = start; w < oben + schritt * 0.999; w += schritt) {
    striche.push(Math.round(w * 1e6) / 1e6);
  }
  return striche;
}

/**
 * Labels of the time axis: every 6 hours over a day, every day over a week;
 * position as share 0…1 of [von, bis].
 */
export function zeitStriche(
  von: Date,
  bis: Date,
  zeitzone = 'Europe/Berlin',
): { anteil: number; text: string }[] {
  const spanne = bis.getTime() - von.getTime();
  if (spanne <= 0) return [];
  const tage = spanne > 36 * 3600_000;
  const schritt = tage ? 24 * 3600_000 : 6 * 3600_000;
  const stunde = new Intl.DateTimeFormat('de-DE', {
    hour: '2-digit',
    hour12: false,
    timeZone: zeitzone,
  });
  const tag = new Intl.DateTimeFormat('de-DE', {
    weekday: 'short',
    day: 'numeric',
    timeZone: zeitzone,
  });
  // full hours of local time: start at the next full hour divisible by the step
  const striche: { anteil: number; text: string }[] = [];
  const erste = Math.ceil(von.getTime() / 3600_000) * 3600_000;
  for (let t = erste; t <= bis.getTime(); t += 3600_000) {
    const d = new Date(t);
    const h = Number(stunde.formatToParts(d).find((p) => p.type === 'hour')?.value ?? NaN) % 24;
    if (tage ? h !== 0 : h % 6 !== 0) continue;
    striche.push({
      anteil: (t - von.getTime()) / spanne,
      text: tage ? tag.format(d).replace(',', '') : `${String(h).padStart(2, '0')}:00`,
    });
    t += schritt - 3600_000;
  }
  return striche;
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
