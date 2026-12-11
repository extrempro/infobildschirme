// Data of the template slides (spec 7.4), computed on the player from the Spielplan snapshot
// of the manifest at the current moment – also offline. Past performances are left out;
// a slide without anything to show is skipped or shows a note, as set in the admin UI.
import type {
  FokusFolie,
  Folie,
  HeuteFolie,
  Manifest,
  SpielplanTermin,
} from '@infobildschirme/manifest';
import { kampagnenDaten } from './kampagnen.ts';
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

function teile(d: Date, zeitzone: string) {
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

function kommende(m: Manifest, jetzt: Date): SpielplanTermin[] {
  return (m.spielplan?.termine ?? [])
    .filter((t) => new Date(t.beginn).getTime() > jetzt.getTime())
    .sort((a, b) => a.beginn.localeCompare(b.beginn) || a.id.localeCompare(b.id));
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
  const alle = kommende(m, jetzt).filter((t) => t.produktion === p.id);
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

/** Whether a slide has something to show now (media slides always). */
export function zeigbar(m: Manifest | null, f: Folie, jetzt: Date): boolean {
  if (f.art !== 'vorlage' && f.art !== 'kampagne') return true;
  if (!m) return false;
  if (f.art === 'kampagne') return kampagnenDaten(m, f, jetzt) !== null;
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

/**
 * First step at which the title fits into three lines without breaking a word; `messen(px)`
 * returns the lines and whether every word fits the width. Words are never hyphenated: at
 * the last step a word that is still too long breaks without a hyphen.
 */
export function titelStufe(messen: (px: number) => { zeilen: number; woerter: boolean }): number {
  for (const px of TITEL_STUFEN) {
    const m = messen(px);
    if (m.zeilen <= TITEL_ZEILEN && m.woerter) return px;
  }
  return TITEL_STUFEN[2];
}
