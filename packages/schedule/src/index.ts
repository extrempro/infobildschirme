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

export type Eintrag = StandardEintrag;

/** Active emergency for the screen (spec 10): shown above everything. */
export interface Notfall {
  id: string;
  text: string;
}

export interface Plan {
  /** IANA time zone, e.g. Europe/Berlin. */
  zeitzone: string;
  /** Active emergency; null or missing = none. */
  notfall?: Notfall | null;
  abschaltzeit: Abschaltzeit | null;
  eintraege: Eintrag[];
}

export type Ergebnis =
  | { art: 'notfall'; notfall_id: string; text: string }
  | { art: 'playlist'; playlist_id: string; eintrag_id: string }
  | { art: 'aus'; grund: 'abschaltzeit' }
  | { art: 'rueckfall'; grund: 'keine_playlist' };

/** What should play at a given moment (spec 9.2). */
export function aufloesen(plan: Plan, zeitpunkt: Date): Ergebnis {
  const jetzt = ortszeit(zeitpunkt, plan.zeitzone);
  // 1. Emergency: above everything, also in the shutdown time.
  if (plan.notfall) return { art: 'notfall', notfall_id: plan.notfall.id, text: plan.notfall.text };
  // 2. special entry, 3. exception: stage 2.
  // 4. Shutdown time.
  if (plan.abschaltzeit && inAbschaltzeit(plan.abschaltzeit, jetzt)) {
    return { art: 'aus', grund: 'abschaltzeit' };
  }
  // 5. Standard entry from the performance schedule: stage 2.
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
export function aktiverEintrag(eintraege: readonly Eintrag[], jetzt: Ortszeit): Eintrag | null {
  const aktiv = eintraege.filter(
    (e) => e.art === 'standard' && e.modus === 'fest' && eintragAktiv(e, jetzt),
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
