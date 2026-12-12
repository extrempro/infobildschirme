// Course of a day (spec 9.1 „Woche“, „Prüfung“, „Zeitreise“): what plays when, and which
// level of the resolution (spec 9.2) decides. Same function as on the player (aufloesen).
import {
  zaehlt,
  aktiveAusnahme,
  aktiverEintrag,
  aktiverSonder,
  aktiverSpielplanEintrag,
  aufloesen,
  EINLASS_MINUTEN,
  inAbschaltzeit,
  NACHLAUF_MINUTEN,
  type Ergebnis,
  type Plan,
} from './index.ts';
import { minuten, ortszeit } from './zeit.ts';

/** Level that decides (spec 9.2) plus the fallback. */
export type Ebene =
  'notfall' | 'sonder' | 'ausnahme' | 'abschaltzeit' | 'spielplan' | 'fest' | 'rueckfall';

/** What every level would say at a moment, regardless of priority. */
export interface Spuren {
  sonder: string | null;
  ausnahme: { id: string; wirkung: 'wochenplan' | 'rueckfall' | 'aus' } | null;
  /** „aus“ = in the shutdown time; „verlaengert“ = shutdown time, but on for a performance. */
  abschaltzeit: 'aus' | 'verlaengert' | null;
  spielplan: string | null;
  fest: string | null;
}

export interface Zustand {
  ergebnis: Ergebnis;
  /** Level that decided the result. */
  ebene: Ebene;
  spuren: Spuren;
}

export interface Abschnitt {
  /** Elapsed minutes since local midnight (a day has 1380, 1440 or 1500). */
  von: number;
  bis: number;
  /** Local wall-clock times „HH:MM“; the end of the day is „24:00“. */
  vonZeit: string;
  bisZeit: string;
  zustand: Zustand;
}

export interface Tag {
  datum: string;
  /** Length of the local day in minutes (daylight saving time: 1380 or 1500). */
  laenge: number;
  abschnitte: Abschnitt[];
}

const MINUTE = 60_000;

/** The moment of local midnight at the start of a date. */
export function ortsMitternacht(datum: string, zeitzone: string): Date {
  let t = Date.parse(`${datum}T00:00:00Z`);
  for (let i = 0; i < 3; i++) {
    const o = ortszeit(new Date(t), zeitzone);
    const tage =
      (Date.parse(`${o.datum}T00:00:00Z`) - Date.parse(`${datum}T00:00:00Z`)) / 86_400_000;
    const abweichung = tage * 1440 + o.minute;
    if (abweichung === 0) break;
    t -= abweichung * MINUTE;
  }
  return new Date(t);
}

/** Date one day later, YYYY-MM-DD. */
export function nachDatum(datum: string, tage = 1): string {
  const d = new Date(`${datum}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + tage);
  return d.toISOString().slice(0, 10);
}

/** State at a moment: the result and what each level says. */
export function zustand(plan: Plan, zeitpunkt: Date): Zustand {
  const ergebnis = aufloesen(plan, zeitpunkt);
  const jetzt = ortszeit(zeitpunkt, plan.zeitzone);
  const t = zeitpunkt.getTime();
  const einlass = (plan.einlass_minuten ?? EINLASS_MINUTEN) * MINUTE;
  const a = aktiveAusnahme(plan.ausnahmen ?? [], jetzt.datum);
  let abschaltzeit: Spuren['abschaltzeit'] = null;
  if (plan.abschaltzeit && inAbschaltzeit(plan.abschaltzeit, jetzt)) {
    const verlaengert =
      plan.abschaltzeit.verlaengern === true &&
      (plan.vorstellungen ?? []).some(
        (v) =>
          zaehlt(v, plan.abschaltzeit!.spielstaetten) &&
          t >= Date.parse(v.beginn) - einlass &&
          t < Date.parse(v.ende) + NACHLAUF_MINUTEN * MINUTE,
      );
    abschaltzeit = verlaengert ? 'verlaengert' : 'aus';
  }
  const spuren: Spuren = {
    sonder: aktiverSonder(plan.eintraege, jetzt)?.id ?? null,
    ausnahme: a ? { id: a.id, wirkung: a.wirkung } : null,
    abschaltzeit,
    spielplan: aktiverSpielplanEintrag(plan, zeitpunkt)?.id ?? null,
    fest: aktiverEintrag(plan.eintraege, jetzt)?.id ?? null,
  };
  return { ergebnis, ebene: ebeneVon(ergebnis, plan), spuren };
}

function ebeneVon(e: Ergebnis, plan: Plan): Ebene {
  if (e.art === 'notfall') return 'notfall';
  if (e.art === 'playlist') {
    const eintrag = plan.eintraege.find((x) => x.id === e.eintrag_id);
    if (eintrag?.art === 'sonder') return 'sonder';
    return eintrag?.modus === 'spielplan' ? 'spielplan' : 'fest';
  }
  if (e.grund === 'ausnahme') return 'ausnahme';
  return e.art === 'aus' ? 'abschaltzeit' : 'rueckfall';
}

function zeitText(zeitpunkt: Date, zeitzone: string): string {
  const m = ortszeit(zeitpunkt, zeitzone).minute;
  return `${String(Math.floor(m / 60)).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`;
}

/**
 * Moments in a day at which the state can change: local times of entries and the shutdown
 * time (with ±60 minutes for the daylight saving switch), performance times and the hours.
 * Between two of them the state is the same, so the course is exact with few evaluations.
 */
function wechsel(plan: Plan, start: number, laenge: number): number[] {
  const lokal = new Set<number>([0]);
  for (let h = 0; h < 25; h++) lokal.add(h * 60);
  const zeit = (z: string | undefined) => {
    if (z) lokal.add(minuten(z, true));
  };
  zeit(plan.abschaltzeit?.aus_ab);
  zeit(plan.abschaltzeit?.an_um);
  for (const e of plan.eintraege) {
    if ('von' in e) {
      zeit(e.von);
      zeit(e.bis);
    }
  }
  const punkte = new Set<number>();
  for (const m of lokal) for (const d of [-60, 0, 60]) punkte.add(m + d);
  const einlass = plan.einlass_minuten ?? EINLASS_MINUTEN;
  for (const v of plan.vorstellungen ?? []) {
    const b = (Date.parse(v.beginn) - start) / MINUTE;
    const e = (Date.parse(v.ende) - start) / MINUTE;
    for (const p of [b - einlass, e, e + NACHLAUF_MINUTEN]) punkte.add(Math.ceil(p));
  }
  return [...punkte].filter((p) => p > 0 && p < laenge).sort((x, y) => x - y);
}

const gleich = (a: Zustand, b: Zustand) => JSON.stringify(a) === JSON.stringify(b);

/** Course of one local day (without emergency: it is not planned). */
export function tagesVerlauf(plan: Plan, datum: string): Tag {
  const ohneNotfall: Plan = { ...plan, notfall: null };
  const start = ortsMitternacht(datum, plan.zeitzone).getTime();
  const ende = ortsMitternacht(nachDatum(datum), plan.zeitzone).getTime();
  const laenge = Math.round((ende - start) / MINUTE);
  const abschnitte: Abschnitt[] = [];
  for (const von of [0, ...wechsel(ohneNotfall, start, laenge)]) {
    const z = zustand(ohneNotfall, new Date(start + von * MINUTE));
    const letzter = abschnitte.at(-1);
    if (letzter && gleich(letzter.zustand, z)) continue;
    if (letzter) {
      letzter.bis = von;
      letzter.bisZeit = zeitText(new Date(start + von * MINUTE), plan.zeitzone);
    }
    abschnitte.push({
      von,
      bis: laenge,
      vonZeit: zeitText(new Date(start + von * MINUTE), plan.zeitzone),
      bisZeit: '24:00',
      zustand: z,
    });
  }
  return { datum, laenge, abschnitte };
}

/**
 * Merges neighbouring sections whose key is the same – e.g. the result bar
 * (`ergebnisSchluessel`) or the lane of one level.
 */
export function zusammenfassen(tag: Tag, schluessel: (z: Zustand) => string): Abschnitt[] {
  const aus: Abschnitt[] = [];
  for (const a of tag.abschnitte) {
    const letzter = aus.at(-1);
    if (letzter && schluessel(letzter.zustand) === schluessel(a.zustand)) {
      letzter.bis = a.bis;
      letzter.bisZeit = a.bisZeit;
    } else {
      aus.push({ ...a });
    }
  }
  return aus;
}

/** Key of what is visible: the result and the level that decided it. */
export const ergebnisSchluessel = (z: Zustand) => `${z.ebene}|${JSON.stringify(z.ergebnis)}`;
