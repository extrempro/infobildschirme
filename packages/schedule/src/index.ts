// Schedule resolution shared by server preview and player (spec 9.2).
// Stage 1 implements steps 4 (shutdown time), 6 (fixed standard entry) and 7 (fallback).
// Steps 1 (emergency), 2 (special entry), 3 (exceptions) and 5 (entry from the performance
// schedule) follow in stage 2; their place in the order is fixed below.
import {
  ALLE_TAGE,
  MINUTEN_PRO_TAG,
  MINUTEN_PRO_WOCHE,
  minuten,
  ortszeit,
  vorDatum,
  vortag,
  type Ortszeit,
  type Wochentag,
} from './zeit.ts';

export * from './zeit.ts';

/** Shutdown time of a group (spec 9.1). Times are local, "HH:MM". */
export interface Abschaltzeit {
  /** Off from … */
  aus_ab: string;
  /** … on again at. */
  an_um: string;
  /** Saturday and Sunday off all day. */
  wochenende: boolean;
  /**
   * On during performances: from the admission until 30 minutes after the end (spec 9.1);
   * missing = no.
   */
  verlaengern?: boolean;
  /** Only performances in these venues extend it (from 0.73.0); missing = all. */
  spielstaetten?: string[];
}

/** Standard entry with fixed times (spec 9.1). */
export interface StandardEintrag {
  id: string;
  art: 'standard';
  modus: 'fest';
  playlist_id: string;
  tage: Wochentag[];
  /** Start, "HH:MM". */
  von: string;
  /** End, "HH:MM" or "24:00". An end before the start runs past midnight into the next day. */
  bis: string;
  /** First local day (YYYY-MM-DD) on which the entry starts; null = no limit. */
  gueltig_ab: string | null;
  /** Last local day on which the entry starts; null = no limit. */
  gueltig_bis: string | null;
}

/** Standard entry from the performance schedule: from admission to the end (spec 9.1). */
export interface SpielplanEintrag {
  id: string;
  art: 'standard';
  modus: 'spielplan';
  playlist_id: string;
  /** Days on which performances count (local day of the start). */
  tage: Wochentag[];
  gueltig_ab: string | null;
  gueltig_bis: string | null;
  /** Only performances in these venues count (from 0.73.0); missing = all. */
  spielstaetten?: string[];
}

/** Special entry on one date, also in the shutdown time (spec 9.1, 9.2 step 2). */
export interface SonderEintrag {
  id: string;
  art: 'sonder';
  playlist_id: string;
  /** Local date YYYY-MM-DD. */
  datum: string;
  von: string;
  /** End on the same day, "HH:MM" or "24:00". */
  bis: string;
}

export type Eintrag = StandardEintrag | SpielplanEintrag | SonderEintrag;

/** A performance of the group's display groups (spec 8.1). Times as ISO 8601. */
export interface Vorstellung {
  beginn: string;
  /** End; the server fills in 3 hours after the start when the API has none. */
  ende: string;
  /** Venue (from 0.73.0); needed when entries or the shutdown time name venues. */
  spielstaette?: string | null;
}

/** Whether a performance counts for a list of venues (missing list = all, from 0.73.0). */
export function zaehlt(v: Vorstellung, spielstaetten: readonly string[] | undefined): boolean {
  return (
    spielstaetten === undefined || (!!v.spielstaette && spielstaetten.includes(v.spielstaette))
  );
}

/** Admission before the start when the area sets none (decision 12/2026). */
export const EINLASS_MINUTEN = 60;
/** The shutdown time is extended until this long after the end of a performance. */
export const NACHLAUF_MINUTEN = 30;

/** Active emergency for the screen (spec 10): shown above everything. */
export interface Notfall {
  id: string;
  text: string;
}

/**
 * Exception on whole local days (spec 9.1, decision 12/2026): closing days entered by hand.
 * „wochenplan“ = the weekly plan applies (e.g. for one group despite a closure of the area).
 */
export interface Ausnahme {
  id: string;
  /** Local dates YYYY-MM-DD, both inclusive. */
  von: string;
  bis: string;
  wirkung: 'wochenplan' | 'rueckfall' | 'aus';
  /** Only for this screen's group (beats one for the whole area). */
  gruppe: boolean;
}

export interface Plan {
  /** IANA time zone, e.g. Europe/Berlin. */
  zeitzone: string;
  /** Active emergency; null or missing = none. */
  notfall?: Notfall | null;
  abschaltzeit: Abschaltzeit | null;
  eintraege: Eintrag[];
  /** Performances for entries „aus dem Spielplan“ and the extended shutdown time. */
  vorstellungen?: Vorstellung[];
  /** Admission in minutes before the start; missing = EINLASS_MINUTEN. */
  einlass_minuten?: number;
  /** Exceptions (closing days); missing = none. */
  ausnahmen?: Ausnahme[];
}

export type Ergebnis =
  | { art: 'notfall'; notfall_id: string; text: string }
  | { art: 'playlist'; playlist_id: string; eintrag_id: string }
  | { art: 'aus'; grund: 'abschaltzeit' | 'ausnahme'; ausnahme_id?: string }
  | { art: 'rueckfall'; grund: 'keine_playlist' | 'ausnahme'; ausnahme_id?: string };

/** What should play at a given moment (spec 9.2). */
export function aufloesen(plan: Plan, zeitpunkt: Date): Ergebnis {
  const jetzt = ortszeit(zeitpunkt, plan.zeitzone);
  // 1. Emergency: above everything, also in the shutdown time.
  if (plan.notfall) return { art: 'notfall', notfall_id: plan.notfall.id, text: plan.notfall.text };
  // 2. Special entry on the date, also in the shutdown time.
  const sonder = aktiverSonder(plan.eintraege, jetzt);
  if (sonder) return { art: 'playlist', playlist_id: sonder.playlist_id, eintrag_id: sonder.id };
  // 3. Exception on the date: off or fallback only; „Wochenplan gilt“ goes on.
  const ausnahme = aktiveAusnahme(plan.ausnahmen ?? [], jetzt.datum);
  if (ausnahme?.wirkung === 'aus')
    return { art: 'aus', grund: 'ausnahme', ausnahme_id: ausnahme.id };
  if (ausnahme?.wirkung === 'rueckfall') {
    return { art: 'rueckfall', grund: 'ausnahme', ausnahme_id: ausnahme.id };
  }
  // 4. Shutdown time – extended during performances (from admission until 30 minutes after).
  const t = zeitpunkt.getTime();
  const einlass = (plan.einlass_minuten ?? EINLASS_MINUTEN) * 60_000;
  const vorstellungen = plan.vorstellungen ?? [];
  if (plan.abschaltzeit && inAbschaltzeit(plan.abschaltzeit, jetzt)) {
    const verlaengert =
      plan.abschaltzeit.verlaengern === true &&
      vorstellungen.some(
        (v) =>
          zaehlt(v, plan.abschaltzeit!.spielstaetten) &&
          t >= Date.parse(v.beginn) - einlass &&
          t < Date.parse(v.ende) + NACHLAUF_MINUTEN * 60_000,
      );
    if (!verlaengert) return { art: 'aus', grund: 'abschaltzeit' };
  }
  // 5. Standard entry from the performance schedule: from admission to the end.
  const ausSpielplan = aktiverSpielplanEintrag(plan, zeitpunkt);
  if (ausSpielplan) {
    return { art: 'playlist', playlist_id: ausSpielplan.playlist_id, eintrag_id: ausSpielplan.id };
  }
  // 6. Standard entry with fixed times.
  const eintrag = aktiverEintrag(plan.eintraege, jetzt);
  if (eintrag) return { art: 'playlist', playlist_id: eintrag.playlist_id, eintrag_id: eintrag.id };
  // 7. Fallback (logo, clock, date).
  return { art: 'rueckfall', grund: 'keine_playlist' };
}

export function inAbschaltzeit(a: Abschaltzeit, jetzt: Ortszeit): boolean {
  if (a.wochenende && (jetzt.tag === 6 || jetzt.tag === 7)) return true;
  const aus = minuten(a.aus_ab);
  const an = minuten(a.an_um);
  if (aus === an) return false;
  return aus > an
    ? jetzt.minute >= aus || jetzt.minute < an
    : jetzt.minute >= aus && jetzt.minute < an;
}

function laenge(e: Pick<StandardEintrag, 'von' | 'bis'>): number {
  const von = minuten(e.von);
  const bis = minuten(e.bis, true);
  return bis > von ? bis - von : MINUTEN_PRO_TAG - von + bis;
}

function gueltigAm(e: StandardEintrag, datum: string): boolean {
  return (!e.gueltig_ab || datum >= e.gueltig_ab) && (!e.gueltig_bis || datum <= e.gueltig_bis);
}

/** Whether the entry covers the local moment (including the part after midnight). */
export function eintragAktiv(e: StandardEintrag, jetzt: Ortszeit): boolean {
  const von = minuten(e.von);
  const dauer = laenge(e);
  // Started today …
  if (e.tage.includes(jetzt.tag) && gueltigAm(e, jetzt.datum)) {
    if (jetzt.minute >= von && jetzt.minute < von + dauer) return true;
  }
  // … or yesterday and still running after midnight.
  if (von + dauer > MINUTEN_PRO_TAG) {
    const gestern = vortag(jetzt.tag);
    if (e.tage.includes(gestern) && gueltigAm(e, vorDatum(jetzt.datum))) {
      return jetzt.minute < von + dauer - MINUTEN_PRO_TAG;
    }
  }
  return false;
}

/**
 * Active fixed standard entry. Overlaps are refused when saving; should two entries
 * still apply, the later start wins, then the smaller ID (deterministic on all players).
 */
export function aktiverEintrag(
  eintraege: readonly Eintrag[],
  jetzt: Ortszeit,
): StandardEintrag | null {
  const aktiv = eintraege.filter(
    (e): e is StandardEintrag =>
      e.art === 'standard' && e.modus === 'fest' && eintragAktiv(e, jetzt),
  );
  aktiv.sort((a, b) => minuten(b.von) - minuten(a.von) || (a.id < b.id ? -1 : 1));
  return aktiv[0] ?? null;
}

/** Half-open intervals [start, end) in minutes since Monday 00:00, wrapped at the week end. */
type Intervall = [number, number];

function wochenIntervalle(start: number, dauer: number): Intervall[] {
  const s = start % MINUTEN_PRO_WOCHE;
  const e = s + dauer;
  if (e <= MINUTEN_PRO_WOCHE) return [[s, e]];
  return [
    [s, MINUTEN_PRO_WOCHE],
    [0, e - MINUTEN_PRO_WOCHE],
  ];
}

function eintragIntervalle(e: Pick<StandardEintrag, 'tage' | 'von' | 'bis'>): Intervall[] {
  const von = minuten(e.von);
  const dauer = laenge(e);
  return e.tage.flatMap((t) => wochenIntervalle((t - 1) * MINUTEN_PRO_TAG + von, dauer));
}

function abschaltIntervalle(a: Abschaltzeit): Intervall[] {
  const result: Intervall[] = [];
  const aus = minuten(a.aus_ab);
  const an = minuten(a.an_um);
  if (aus !== an) {
    const dauer = aus < an ? an - aus : MINUTEN_PRO_TAG - aus + an;
    for (const t of ALLE_TAGE) {
      result.push(...wochenIntervalle((t - 1) * MINUTEN_PRO_TAG + aus, dauer));
    }
  }
  if (a.wochenende) result.push([5 * MINUTEN_PRO_TAG, MINUTEN_PRO_WOCHE]);
  return result;
}

function schneiden(a: readonly Intervall[], b: readonly Intervall[]): boolean {
  return a.some(([s1, e1]) => b.some(([s2, e2]) => s1 < e2 && s2 < e1));
}

function zeitraumUeberschneidet(
  a: Pick<StandardEintrag, 'gueltig_ab' | 'gueltig_bis'>,
  b: Pick<StandardEintrag, 'gueltig_ab' | 'gueltig_bis'>,
): boolean {
  // A day before the other's start still overlaps when it runs past midnight; the
  // check stays on the safe side and only compares whole periods.
  if (a.gueltig_bis && b.gueltig_ab && vorDatum(b.gueltig_ab) > a.gueltig_bis) return false;
  if (b.gueltig_bis && a.gueltig_ab && vorDatum(a.gueltig_ab) > b.gueltig_bis) return false;
  return true;
}

/** Whether two fixed standard entries overlap at any time (spec 9.1: not saved). */
export function ueberschneiden(a: StandardEintrag, b: StandardEintrag): boolean {
  return zeitraumUeberschneidet(a, b) && schneiden(eintragIntervalle(a), eintragIntervalle(b));
}

/** Whether an entry falls at least partly into the shutdown time (spec 9.1: warning). */
export function teilweiseInAbschaltzeit(
  e: Pick<StandardEintrag, 'tage' | 'von' | 'bis'>,
  a: Abschaltzeit | null,
): boolean {
  return a !== null && schneiden(eintragIntervalle(e), abschaltIntervalle(a));
}

/** Special entry active at the local moment (same day, [von, bis)). Several: later start wins. */
export function aktiverSonder(
  eintraege: readonly Eintrag[],
  jetzt: Ortszeit,
): SonderEintrag | null {
  const aktiv = eintraege.filter(
    (e): e is SonderEintrag =>
      e.art === 'sonder' &&
      e.datum === jetzt.datum &&
      jetzt.minute >= minuten(e.von) &&
      jetzt.minute < minuten(e.bis, true),
  );
  aktiv.sort((a, b) => minuten(b.von) - minuten(a.von) || (a.id < b.id ? -1 : 1));
  return aktiv[0] ?? null;
}

/**
 * Entry „aus dem Spielplan“ for a performance running now (from admission to the end) that
 * starts on one of its days within its validity. Several: the one of the later performance,
 * then the smaller ID.
 */
export function aktiverSpielplanEintrag(plan: Plan, zeitpunkt: Date): SpielplanEintrag | null {
  const eintraege = plan.eintraege.filter(
    (e): e is SpielplanEintrag => e.art === 'standard' && e.modus === 'spielplan',
  );
  if (eintraege.length === 0) return null;
  const t = zeitpunkt.getTime();
  const einlass = (plan.einlass_minuten ?? EINLASS_MINUTEN) * 60_000;
  const laufend = (plan.vorstellungen ?? [])
    .filter((v) => t >= Date.parse(v.beginn) - einlass && t < Date.parse(v.ende))
    .sort((a, b) => Date.parse(b.beginn) - Date.parse(a.beginn));
  for (const v of laufend) {
    const start = ortszeit(new Date(v.beginn), plan.zeitzone);
    const passend = eintraege
      .filter(
        (e) =>
          zaehlt(v, e.spielstaetten) &&
          e.tage.includes(start.tag) &&
          (!e.gueltig_ab || start.datum >= e.gueltig_ab) &&
          (!e.gueltig_bis || start.datum <= e.gueltig_bis),
      )
      .sort((a, b) => (a.id < b.id ? -1 : 1));
    if (passend[0]) return passend[0];
  }
  return null;
}

/** Whether two special entries on the same date overlap (not saved, like fixed entries). */
export function sonderUeberschneiden(
  a: Pick<SonderEintrag, 'datum' | 'von' | 'bis'>,
  b: Pick<SonderEintrag, 'datum' | 'von' | 'bis'>,
): boolean {
  return (
    a.datum === b.datum &&
    minuten(a.von) < minuten(b.bis, true) &&
    minuten(b.von) < minuten(a.bis, true)
  );
}

/**
 * Exception that applies on a local date: one for the group beats one for the whole area;
 * at the same level „aus“ beats „rueckfall“ beats „wochenplan“, then the smaller ID.
 */
export function aktiveAusnahme(ausnahmen: readonly Ausnahme[], datum: string): Ausnahme | null {
  const rang = { aus: 0, rueckfall: 1, wochenplan: 2 } as const;
  const gilt = ausnahmen
    .filter((a) => a.von <= datum && datum <= a.bis)
    .sort(
      (a, b) =>
        Number(b.gruppe) - Number(a.gruppe) ||
        rang[a.wirkung] - rang[b.wirkung] ||
        (a.id < b.id ? -1 : 1),
    );
  return gilt[0] ?? null;
}
export * from './verlauf.ts';
