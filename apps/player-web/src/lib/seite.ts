// Data of the slide „Seite“ (from 0.54.0): live blocks from the performance snapshot of the
// manifest, worked out at the current moment – also offline. Pure functions.
import type {
  BausteinZone,
  FokusFolie,
  Manifest,
  SeiteFolie,
  SpielplanTermin,
  Zone,
} from '@infobildschirme/manifest';
import {
  fokusDaten,
  heuteDaten,
  kommende,
  teile,
  type FokusDaten,
  type HeuteDaten,
} from './vorlagen.ts';

export interface ListenTermin {
  id: string;
  /** „Fr 11.12.“ */
  tag: string;
  uhrzeit: string;
  /** Title of the production; null when the block shows one production only. */
  titel: string | null;
  ort: string | null;
  /** „Premiere“, „Restkarten“ … (ticket state only when the block shows it) */
  hinweis: string | null;
  /** For a coloured badge: kind of note. */
  marke: 'premiere' | 'restkarten' | 'ausverkauft' | null;
}

const gleich = (a: string | null | undefined, b: string | null | undefined) =>
  (a ?? '').trim().toLocaleLowerCase('de') === (b ?? '').trim().toLocaleLowerCase('de');

function marke(t: SpielplanTermin, kartenstatus: boolean): ListenTermin['marke'] {
  if (t.hinweis && /premiere/i.test(t.hinweis)) return 'premiere';
  if (!kartenstatus) return null;
  if (t.kartenstatus === 'Ausverkauft') return 'ausverkauft';
  if (t.kartenstatus === 'Restkarten') return 'restkarten';
  return null;
}

function zeile(
  m: Manifest,
  t: SpielplanTermin,
  mitTitel: boolean,
  kartenstatus: boolean,
): ListenTermin | null {
  const p = m.spielplan?.produktionen.find((x) => x.id === t.produktion);
  if (!p) return null;
  const z = teile(new Date(t.beginn), m.bildschirm.zeitzone);
  const notiz = [t.hinweis, kartenstatus ? t.kartenstatus : null].filter((x): x is string => !!x);
  return {
    id: t.id,
    tag: `${z.wochentag} ${z.datum}`,
    uhrzeit: z.uhrzeit,
    titel: mitTitel ? p.titel : null,
    ort: t.spielstaette,
    hinweis: notiz.length > 0 ? notiz.join(' · ') : null,
    marke: marke(t, kartenstatus),
  };
}

type Termine = Extract<BausteinZone, { baustein: 'termine' }>;
type Heute = Extract<BausteinZone, { baustein: 'heute' }>;
type Woche = Extract<BausteinZone, { baustein: 'woche' }>;
type Premiere = Extract<BausteinZone, { baustein: 'premiere' }>;

/** Upcoming performances of the block „Termine“, filtered by venue, section, production. */
export function termineListe(m: Manifest, z: Termine, jetzt: Date): ListenTermin[] {
  const produktionen = new Map((m.spielplan?.produktionen ?? []).map((p) => [p.id, p]));
  return kommende(m, jetzt)
    .filter((t) => !z.produktion || t.produktion === z.produktion)
    .filter((t) => !z.spielstaette || gleich(t.spielstaette, z.spielstaette))
    .filter(
      (t) => !z.sparte || gleich(t.sparte ?? produktionen.get(t.produktion)?.sparte, z.sparte),
    )
    .flatMap((t) => zeile(m, t, !z.produktion, z.kartenstatus) ?? []);
}

/** Today's performances not yet begun (block „Heute“); as the former template's data. */
export function heuteBaustein(m: Manifest, z: Heute, jetzt: Date): HeuteDaten {
  return (
    heuteDaten(
      m,
      {
        id: '',
        art: 'vorlage',
        vorlage: 'heute',
        dauer_ms: 1000,
        spielstaette: z.spielstaette,
        leer: 'hinweis',
      },
      jetzt,
    ) ?? { datum: '', zeilen: [] }
  );
}

export interface WochenTag {
  /** „Mo 14.12.“ */
  tag: string;
  termine: ListenTermin[];
}

const iso = (d: Date, zone: string) =>
  new Intl.DateTimeFormat('sv-SE', { timeZone: zone }).format(d);

/**
 * This week (today to Sunday) or the next (Monday to Sunday), one entry per day; days
 * without a performance stay in the list (shown as „spielfrei“).
 */
export function wocheTage(m: Manifest, z: Woche, jetzt: Date): WochenTag[] {
  const zone = m.bildschirm.zeitzone;
  const [j, mo, d] = iso(jetzt, zone).split('-').map(Number) as [number, number, number];
  const heute = new Date(Date.UTC(j, mo - 1, d));
  const wt = (heute.getUTCDay() + 6) % 7; // 0 = Monday
  const start = z.woche === 'diese' ? 0 : 7 - wt;
  const ende = 7 - wt + (z.woche === 'diese' ? 0 : 7);
  const tage: { iso: string; text: string }[] = [];
  for (let i = start; i < ende; i++) {
    const t = new Date(heute.getTime() + i * 86_400_000);
    const teil = teile(new Date(t.getTime() + 12 * 3_600_000), 'UTC');
    tage.push({ iso: t.toISOString().slice(0, 10), text: `${teil.wochentag} ${teil.datum}` });
  }
  const liste = kommende(m, jetzt);
  return tage.map(({ iso: tag, text }) => ({
    tag: text,
    termine: liste
      .filter((t) => iso(new Date(t.beginn), zone) === tag)
      .flatMap((t) => zeile(m, t, true, true) ?? []),
  }));
}

/** Data of the block „Produktion“: as a focus slide with all upcoming dates and the image. */
export function produktionDaten(m: Manifest, produktion: string, jetzt: Date): FokusDaten | null {
  const f: FokusFolie = {
    id: produktion,
    art: 'vorlage',
    vorlage: 'fokus',
    dauer_ms: 1000,
    produktion,
    termine: 60,
    besetzung: false,
    bild: true,
    leer: 'zeigen',
    titel: null,
    untertitel: null,
  };
  return fokusDaten(m, f, jetzt);
}

export interface PremiereDaten {
  titel: string;
  untertitel: string | null;
  ort: string | null;
  /** „Sa 23.1. · 19:00“ */
  wann: string;
  /** Calendar days until the premiere (0 = today). */
  tage: number;
}

/** Next premiere (picked by the server); null = none known or already begun. */
export function premiereDaten(m: Manifest, z: Premiere, jetzt: Date): PremiereDaten | null {
  if (!z.produktion || !z.beginn) return null;
  const beginn = new Date(z.beginn);
  if (beginn.getTime() <= jetzt.getTime()) return null;
  const p = m.spielplan?.produktionen.find((x) => x.id === z.produktion);
  if (!p) return null;
  const zone = m.bildschirm.zeitzone;
  const t = m.spielplan?.termine.find((x) => x.produktion === p.id && x.beginn === z.beginn);
  const tage = Math.round(
    (Date.parse(`${iso(beginn, zone)}T00:00:00Z`) - Date.parse(`${iso(jetzt, zone)}T00:00:00Z`)) /
      86_400_000,
  );
  const w = teile(beginn, zone);
  return {
    titel: p.titel,
    untertitel: p.untertitel,
    ort: t?.spielstaette ?? null,
    wann: `${w.wochentag} ${w.datum} · ${w.uhrzeit}`,
    tage,
  };
}

/** Next performance today (foot strip). */
export function naechsteHeute(
  m: Manifest,
  jetzt: Date,
  /** From 0.86.0: productions another zone of the page shows – their performance is left out. */
  ohne: readonly string[] = [],
): ListenTermin | null {
  const heute = iso(jetzt, m.bildschirm.zeitzone);
  const t = kommende(m, jetzt).find(
    (x) => iso(new Date(x.beginn), m.bildschirm.zeitzone) === heute,
  );
  if (!t || ohne.includes(t.produktion)) return null;
  return zeile(m, t, true, false);
}

/** Productions shown by the blocks of a page (production, its dates, next premiere). */
export function seitenProduktionen(zonen: readonly Zone[]): string[] {
  return zonen.flatMap((z) =>
    z.art === 'baustein' &&
    (z.baustein === 'produktion' || z.baustein === 'termine' || z.baustein === 'premiere') &&
    z.produktion
      ? [z.produktion]
      : [],
  );
}

/**
 * Whether the page has something to show: skipped when a block „Heute“ set to skip has
 * nothing left, or a block „Produktion“ lost its production.
 */
export function seiteZeigbar(m: Manifest, f: SeiteFolie, jetzt: Date): boolean {
  return f.zonen.every((z) => {
    if (z.art !== 'baustein') return true;
    if (z.baustein === 'heute' && z.leer === 'ueberspringen') {
      return heuteBaustein(m, z, jetzt).zeilen.length > 0;
    }
    if (z.baustein === 'produktion') return produktionDaten(m, z.produktion, jetzt) !== null;
    return true;
  });
}
