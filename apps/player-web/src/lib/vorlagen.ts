// Data of the template slides (spec 7.4), computed on the player from the Spielplan snapshot
// of the manifest at the current moment – also offline. Past performances are left out;
// a slide without anything to show is skipped or shows a note, as set in the admin UI.
import type {
  FokusFolie,
  Folie,
  HeuteFolie,
  HinweisFolie,
  Manifest,
  MonatFolie,
  SpielplanTermin,
} from '@infobildschirme/manifest';
import { kampagnenDaten } from './kampagnen.ts';
import { seiteZeigbar } from './seite.ts';
import { medienUrl } from './wiedergabe.ts';

export interface TerminAnzeige {
  id: string;
  /** „Sa“ */
  wochentag: string;
  /** „23.1.“ */
  datum: string;
  /** „19:00“ */
  uhrzeit: string;
  /** Note and ticket state, e.g. „Premiere · Restkarten“ */
  hinweis: string | null;
  /** Venue, only when the dates shown are in several venues. */
  ort: string | null;
}

export interface FokusDaten {
  titel: string;
  untertitel: string | null;
  spielstaette: string | null;
  /** Leading team as blocks „Rolle“ / „Namen“. */
  leitung: { rolle: string; namen: string }[];
  /** Cast as one line „Mit …“ (from 0.28.0, when the slide shows it). */
  besetzung: string | null;
  termine: TerminAnzeige[];
  bild: { url: string; nachweis: string | null; alt: string } | null;
  /** Accent colour of the production; null = token screen-accent. */
  farbe: string | null;
  /** Brand line beside the logo (section of the production, else the general one). */
  kopf: { links: string; rechts: string } | null;
  /** Web address at the foot. */
  fuss: string | null;
  /** QR code beside the web address (from 0.45.0). */
  qr: boolean;
  /** Series above the title (from 0.33.0). */
  reihe: string | null;
  /** „Störer“: promotional line as a badge in the dates column (from 0.33.0). */
  stoerer: string | null;
}

export interface HeuteZeile {
  id: string;
  uhrzeit: string;
  titel: string;
  untertitel: string | null;
  spielstaette: string | null;
  hinweis: string | null;
}

export interface HeuteDaten {
  /** „Mittwoch, 13.1.“ */
  datum: string;
  zeilen: HeuteZeile[];
}

export function teile(d: Date, zeitzone: string) {
  const t = Object.fromEntries(
    new Intl.DateTimeFormat('de-DE', {
      timeZone: zeitzone,
      weekday: 'short',
      day: 'numeric',
      month: 'numeric',
      year: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
      hourCycle: 'h23',
    })
      .formatToParts(d)
      .map((p) => [p.type, p.value]),
  );
  return {
    wochentag: String(t.weekday).replace('.', ''),
    datum: `${t.day}.${t.month}.`,
    tag: `${t.year}-${t.month}-${t.day}`,
    uhrzeit: `${t.hour}:${t.minute}`,
  };
}

/** Note and ticket state; a note that is already the „Störer“ is left out (no doubles). */
function hinweis(t: SpielplanTermin, stoerer: string | null = null): string | null {
  const teileListe = [t.hinweis === stoerer ? null : t.hinweis, t.kartenstatus].filter(
    (x): x is string => !!x,
  );
  return teileListe.length > 0 ? teileListe.join(' · ') : null;
}

export function kommende(m: Manifest, jetzt: Date): SpielplanTermin[] {
  return (m.spielplan?.termine ?? [])
    .filter((t) => new Date(t.beginn).getTime() > jetzt.getTime())
    .sort((a, b) => a.beginn.localeCompare(b.beginn) || a.id.localeCompare(b.id));
}

/**
 * Filter of a slide (from 0.73.0): without a list or with an empty one everything counts,
 * otherwise only the listed names.
 */
export function passt(liste: readonly string[] | undefined, wert: string | null | undefined) {
  return !liste || liste.length === 0 || (!!wert && liste.includes(wert));
}

/** Stable pick from the colours for a production: same on every screen and every round. */
export function farbeFuer(farben: readonly string[], produktion: string): string | null {
  if (farben.length === 0) return null;
  // FNV-1a over the id: cheap and spreads similar ids.
  let h = 0x811c9dc5;
  for (let i = 0; i < produktion.length; i++) {
    h ^= produktion.charCodeAt(i);
    h = Math.imul(h, 0x01000193) >>> 0;
  }
  return farben[h % farben.length]!;
}

/** Brand line for a section: its own, else the general one, else none. */
export function kopfFuer(
  kopf: readonly { sparte: string | null; links: string; rechts: string }[],
  sparte: string | null,
): { links: string; rechts: string } | null {
  const s = sparte?.toLowerCase() ?? null;
  const k =
    (s ? kopf.find((x) => x.sparte?.toLowerCase() === s) : undefined) ??
    kopf.find((x) => x.sparte === null);
  return k ? { links: k.links, rechts: k.rechts } : null;
}

/** Data of a "Fokus" slide; null = skip (production gone, or no dates and set to skip). */
export function fokusDaten(m: Manifest, f: FokusFolie, jetzt: Date): FokusDaten | null {
  const p = m.spielplan?.produktionen.find((x) => x.id === f.produktion);
  if (!p) return null;
  const alle = kommende(m, jetzt).filter(
    (t) => t.produktion === p.id && passt(f.spielstaetten, t.spielstaette),
  );
  if (alle.length === 0 && f.leer === 'ueberspringen') return null;
  const zone = m.bildschirm.zeitzone;
  const termine = alle.slice(0, f.termine);
  const orte = [
    ...new Set((termine.length > 0 ? termine : alle.slice(0, 1)).map((t) => t.spielstaette)),
  ];
  const d = m.darstellung;
  const einOrt = orte.length === 1;
  const stoerer = p.stoerer ?? null;
  return {
    titel: f.titel ?? p.titel,
    untertitel: f.untertitel ?? p.untertitel,
    // One venue for all dates shown: in the head; several: at each date.
    spielstaette: einOrt ? (orte[0] ?? null) : null,
    leitung: p.leitung.map((l) => ({ rolle: l.rolle, namen: l.namen.join(', ') })),
    besetzung: f.besetzung === false ? null : (p.besetzung ?? null),
    termine: termine.map((t) => {
      const z = teile(new Date(t.beginn), zone);
      return {
        id: t.id,
        wochentag: z.wochentag,
        datum: z.datum,
        uhrzeit: z.uhrzeit,
        hinweis: hinweis(t, stoerer),
        ort: einOrt ? null : t.spielstaette,
      };
    }),
    farbe: d ? farbeFuer(d.farben, p.id) : null,
    kopf: d ? kopfFuer(d.kopf, p.sparte ?? null) : null,
    fuss: d?.fuss ?? null,
    qr: d?.qr === true,
    reihe: p.reihe ?? null,
    stoerer,
    bild:
      f.bild && p.bild
        ? {
            url: medienUrl(p.bild.datei),
            nachweis: p.bild.nachweis ? `Foto: ${p.bild.nachweis}` : null,
            alt: p.bild.alt ?? '',
          }
        : null,
  };
}

/** Today's performances not yet begun; null = skip (nothing left and set to skip). */
export function heuteDaten(m: Manifest, f: HeuteFolie, jetzt: Date): HeuteDaten | null {
  const zone = m.bildschirm.zeitzone;
  const heute = teile(jetzt, zone).tag;
  const produktionen = new Map((m.spielplan?.produktionen ?? []).map((p) => [p.id, p]));
  const zeilen = kommende(m, jetzt)
    .filter((t) => teile(new Date(t.beginn), zone).tag === heute)
    .filter((t) => !f.spielstaette || t.spielstaette === f.spielstaette)
    .flatMap((t) => {
      const p = produktionen.get(t.produktion);
      if (!p) return [];
      return [
        {
          id: t.id,
          uhrzeit: teile(new Date(t.beginn), zone).uhrzeit,
          titel: p.titel,
          untertitel: p.untertitel,
          spielstaette: f.spielstaette ? null : t.spielstaette,
          hinweis: hinweis(t),
        },
      ];
    });
  if (zeilen.length === 0 && f.leer === 'ueberspringen') return null;
  const datum = new Intl.DateTimeFormat('de-DE', {
    timeZone: zone,
    weekday: 'long',
    day: 'numeric',
    month: 'numeric',
  }).format(jetzt);
  return { datum, zeilen };
}

export interface MonatZeile {
  id: string;
  /** „2026-12“: rows of one month belong together */
  monat: string;
  /** „DEZEMBER 2026“ */
  monatName: string;
  /** „2026-12-10“ */
  tag: string;
  /** „Do 10“ */
  tagText: string;
  wochenende: boolean;
  uhrzeit: string;
  sparte: string | null;
  oberzeile: string | null;
  titel: string;
  untertitel: string | null;
  /** Venue and introduction: „Spielstätte A · Einführung 18:45“ */
  ort: string | null;
  /** „€ 7 – 122“, „€ 12“ */
  preis: string | null;
}

export interface MonatDaten {
  /** Rows until the end of the month, then those of the next month (to fill a page) */
  zeilen: MonatZeile[];
  /** Last day of the regular period (end of the month) */
  bis: string;
  kopf: { links: string; rechts: string } | null;
  fuss: string | null;
  /** QR code beside the web address (from 0.45.0) */
  qr: boolean;
}

/**
 * Last day (YYYY-MM-DD) of the month of `heute` (YYYY-MM-DD), or of a later month (`spaeter`).
 * The „Monatsspielplan“ shows until the end of the month and fills a page that is less than
 * two thirds full with the days of the next month (`monatSeiten`).
 */
export function monatEnde(heute: string, spaeter = 0): string {
  const [j, m] = heute.split('-').map(Number) as [number, number, number];
  const ende = new Date(Date.UTC(j, m + spaeter, 0));
  return ende.toISOString().slice(0, 10);
}

/** „€ 7 – 122“, „€ 12“, „€ 19,50“ */
export function preisText(p: { min: number; max: number } | null | undefined): string | null {
  if (!p) return null;
  const zahl = (n: number) =>
    new Intl.NumberFormat('de-DE', {
      minimumFractionDigits: Number.isInteger(n) ? 0 : 2,
      maximumFractionDigits: 2,
    }).format(n);
  return p.min === p.max ? `€ ${zahl(p.min)}` : `€ ${zahl(p.min)} – ${zahl(p.max)}`;
}

const MONATE = [
  'JANUAR',
  'FEBRUAR',
  'MÄRZ',
  'APRIL',
  'MAI',
  'JUNI',
  'JULI',
  'AUGUST',
  'SEPTEMBER',
  'OKTOBER',
  'NOVEMBER',
  'DEZEMBER',
];

/**
 * „Monatsspielplan“ (spec 7.4): the performances not yet begun from today to the end of the
 * month (in its last week to the end of the next one); null = skip (nothing, set to skip).
 */
export function monatDaten(m: Manifest, f: MonatFolie, jetzt: Date): MonatDaten | null {
  const zone = m.bildschirm.zeitzone;
  // ISO date (zero-padded, sortable) in the zone of the screen
  const iso = new Intl.DateTimeFormat('sv-SE', { timeZone: zone });
  const heute = iso.format(jetzt);
  const bis = monatEnde(heute);
  const reserve = monatEnde(heute, 1);
  const produktionen = new Map((m.spielplan?.produktionen ?? []).map((p) => [p.id, p]));
  const zeilen = kommende(m, jetzt).flatMap((t): MonatZeile[] => {
    const p = produktionen.get(t.produktion);
    if (!p) return [];
    if (!passt(f.spielstaetten, t.spielstaette) || !passt(f.sparten, p.sparte)) return [];
    const b = new Date(t.beginn);
    const z = { ...teile(b, zone), tag: iso.format(b) };
    if (z.tag > reserve) return [];
    const [jahr, monat] = z.tag.split('-');
    const wt = new Intl.DateTimeFormat('de-DE', { timeZone: zone, weekday: 'short' })
      .format(b)
      .replace('.', '');
    const einfuehrung = t.einfuehrung
      ? `${t.einfuehrung.art} ${teile(new Date(t.einfuehrung.beginn), zone).uhrzeit}`
      : null;
    const ort = [t.spielstaette, einfuehrung].filter((x): x is string => !!x).join(' · ');
    return [
      {
        id: t.id,
        monat: `${jahr}-${monat}`,
        monatName: `${MONATE[Number(monat) - 1]} ${jahr}`,
        tag: z.tag,
        tagText: `${wt} ${Number(z.tag.slice(8))}`,
        wochenende: wt === 'Sa' || wt === 'So',
        uhrzeit: z.uhrzeit,
        sparte: t.sparte ?? null,
        oberzeile: t.oberzeile ?? null,
        titel: p.titel,
        untertitel: p.untertitel,
        ort: ort || null,
        preis: preisText(t.preis),
      },
    ];
  });
  if (zeilen.length === 0 && f.leer === 'ueberspringen') return null;
  const d = m.darstellung;
  return {
    zeilen,
    bis,
    kopf: d ? kopfFuer(d.kopf, null) : null,
    fuss: d?.fuss ?? null,
    qr: d?.qr === true,
  };
}

/** Rows per column: greedy, by measured heights; each page starts with its month heading. */
export interface MonatSpalte {
  /** Month heading at the top of the column (start of a month or of a page) */
  teile: ({ art: 'monat'; text: string } | { art: 'zeile'; zeile: MonatZeile; mitTag: boolean })[];
}

/** A page filled less than this share gets the days of the next month. */
export const MONAT_MINDESTENS = 2 / 3;

/**
 * Splits rows into pages of `spalten` columns of height `hoehe`; `zeile(i)` and `kopf` are the
 * measured heights of row i and of a month heading. A row taller than a column gets one alone.
 * Rows after `bis` only fill the last page: if it is less than two thirds full, whole days of
 * the next month follow as long as they fit on it (never a page of their own).
 */
export function monatSeiten(
  zeilen: MonatZeile[],
  spalten: number,
  hoehe: number,
  zeile: (i: number) => number,
  kopf: number,
  bis: string | null = null,
): MonatSpalte[][] {
  const n = bis === null ? zeilen.length : zeilen.findIndex((z) => z.tag > bis);
  if (n < 0 || n === zeilen.length) return verteilen(zeilen, spalten, hoehe, zeile, kopf);
  const haupt = verteilen(zeilen.slice(0, n), spalten, hoehe, zeile, kopf);
  const index = new Map(zeilen.map((z, i) => [z.id, i]));
  const letzte = haupt[haupt.length - 1]!;
  const belegt = letzte
    .flatMap((sp) => sp.teile)
    .reduce((s, t) => s + (t.art === 'monat' ? kopf : zeile(index.get(t.zeile.id)!)), 0);
  if (belegt >= MONAT_MINDESTENS * spalten * hoehe) return haupt;
  const alle = verteilen(zeilen, spalten, hoehe, zeile, kopf);
  const seiten = alle.slice(0, haupt.length);
  const weiter = alle[haupt.length]?.flatMap((sp) => sp.teile).find((t) => t.art === 'zeile');
  if (weiter?.art !== 'zeile') return seiten;
  // The day that continues on the next page stays off entirely (days are never split).
  const tag = weiter.zeile.tag;
  const ende = seiten[seiten.length - 1]!.map((sp) => ({
    teile: sp.teile.filter((t) => t.art === 'monat' || t.zeile.tag !== tag),
  }))
    .map((sp) => {
      // no month heading at the end of a column without rows below it
      const teile = [...sp.teile];
      while (teile.length > 0 && teile[teile.length - 1]!.art === 'monat') teile.pop();
      return { teile };
    })
    .filter((sp) => sp.teile.length > 0);
  seiten[seiten.length - 1] = ende;
  return seiten;
}

function verteilen(
  zeilen: MonatZeile[],
  spalten: number,
  hoehe: number,
  zeile: (i: number) => number,
  kopf: number,
): MonatSpalte[][] {
  const seiten: MonatSpalte[][] = [];
  let seite: MonatSpalte[] = [];
  let spalte: MonatSpalte = { teile: [] };
  let frei = hoehe;
  let letzterMonat: string | null = null;
  let letzterTag: string | null = null;
  const neueSpalte = () => {
    if (spalte.teile.length > 0) seite.push(spalte);
    if (seite.length === spalten) {
      seiten.push(seite);
      seite = [];
      letzterMonat = null;
      letzterTag = null;
    }
    spalte = { teile: [] };
    frei = hoehe;
  };
  zeilen.forEach((z, i) => {
    const monatNeu = z.monat !== letzterMonat;
    const noetig = zeile(i) + (monatNeu ? kopf : 0);
    if (noetig > frei && spalte.teile.length > 0) {
      neueSpalte();
    }
    const nachSeitenwechsel = letzterMonat === null;
    if (z.monat !== letzterMonat) {
      spalte.teile.push({ art: 'monat', text: z.monatName });
      frei -= kopf;
      letzterMonat = z.monat;
    }
    spalte.teile.push({
      art: 'zeile',
      zeile: z,
      mitTag: z.tag !== letzterTag || nachSeitenwechsel,
    });
    letzterTag = z.tag;
    frei -= zeile(i);
  });
  if (spalte.teile.length > 0) seite.push(spalte);
  if (seite.length > 0) seiten.push(seite);
  return seiten.length > 0 ? seiten : [[]];
}

/** Whether a slide has something to show now (media slides always). */
/**
 * A note shows up to and including its day `bis` in the screen's time zone (from 0.76.0),
 * also offline.
 */
export function hinweisAktiv(f: HinweisFolie, jetzt: Date, zeitzone: string): boolean {
  const heute = new Intl.DateTimeFormat('sv-SE', { timeZone: zeitzone }).format(jetzt);
  return heute <= f.bis;
}

export function zeigbar(m: Manifest | null, f: Folie, jetzt: Date): boolean {
  if (f.art === 'seite') return m !== null && seiteZeigbar(m, f, jetzt);
  if (f.art !== 'vorlage' && f.art !== 'kampagne') return true;
  if (!m) return false;
  if (f.art === 'vorlage' && f.vorlage === 'hinweis') {
    return hinweisAktiv(f, jetzt, m.bildschirm.zeitzone);
  }
  if (f.art === 'kampagne') return kampagnenDaten(m, f, jetzt) !== null;
  if (f.vorlage === 'monat') return monatDaten(m, f, jetzt) !== null;
  return f.vorlage === 'fokus'
    ? fokusDaten(m, f, jetzt) !== null
    : heuteDaten(m, f, jetzt) !== null;
}

/** Splits rows into pages of at most `je` rows (at least one page). */
export function seiten<T>(zeilen: T[], je: number): T[][] {
  if (zeilen.length === 0) return [[]];
  const n = Math.max(1, je);
  return Array.from({ length: Math.ceil(zeilen.length / n) }, (_, i) =>
    zeilen.slice(i * n, i * n + n),
  );
}

/** Title size steps (design rules): 112, 92, 72 px; never cut. */
export const TITEL_STUFEN = [112, 92, 72] as const;
export const TITEL_ZEILEN = 3;

/** Only for a single word too wide even at 72 px (e.g. a long compound noun): 64, 56 px. */
export const TITEL_NOTSTUFEN = [64, 56] as const;

/**
 * First step at which the title fits into three lines without breaking a word; `messen(px)`
 * returns the lines and whether every word fits the width. Words are never hyphenated. If a
 * word is still too wide at 72 px, the title steps further down until it fits; only below
 * 56 px a word breaks (without a hyphen).
 */
export function titelStufe(messen: (px: number) => { zeilen: number; woerter: boolean }): number {
  for (const px of TITEL_STUFEN) {
    const m = messen(px);
    if (m.zeilen <= TITEL_ZEILEN && m.woerter) return px;
  }
  if (messen(TITEL_STUFEN[2]).woerter) return TITEL_STUFEN[2];
  for (const px of TITEL_NOTSTUFEN) if (messen(px).woerter) return px;
  return TITEL_NOTSTUFEN[1];
}

/** Keeps a leading number with the next word: „6. Philharmonisches Konzert“ never leaves „6.“ alone. */
export function titelText(titel: string): string {
  return titel.replace(/(^|\s)(\d+\.?)\s+(?=\S)/g, '$1$2\u00a0');
}

/** Names of the cast: the server joins them with commas (spec, field mapping); the first may carry „Mit “. */
export function besetzungNamen(text: string): string[] {
  return text
    .split(',')
    .map((n) => n.trim())
    .filter((n) => n.length > 0);
}

/** A name stays on one line (no-break spaces) unless it is too long for that. */
const zusammen = (name: string) => (name.length <= 28 ? name.replace(/ /g, '\u00a0') : name);

/** The first `n` names, „u. a.“ when names are left out; never cut or wrapped inside a name. */
export function besetzungKurz(namen: string[], n: number): string {
  const teil = n >= namen.length ? namen : namen.slice(0, Math.max(n, 1));
  const text = teil.map(zusammen).join(', ');
  return n >= namen.length ? text : `${text} u.\u00a0a.`;
}

/** Largest n in 1…gesamt for which `passt(n)` holds (monotone, binary search); 0 when none. */
export function groessteAnzahl(gesamt: number, passt: (n: number) => boolean): number {
  let lo = 0;
  let hi = gesamt;
  while (lo < hi) {
    const mitte = Math.ceil((lo + hi) / 2);
    if (passt(mitte)) lo = mitte;
    else hi = mitte - 1;
  }
  return lo;
}
