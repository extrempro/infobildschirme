// Texts of campaigns (spec 7.5), shared by the admin UI and the manifest builder: the strip
// under the trailer and the effective end. Pure functions, times in Europe/Berlin.

export const EINBLENDUNG_MAX = 60;
const ZONE = 'Europe/Berlin';

export interface TerminKurz {
  /** ISO time of the start */
  beginn: string;
  terminart: string | null;
  /** Ticket state as shown on screens */
  kartenstatus: 'Ausverkauft' | 'Restkarten' | null;
}

const tag = new Intl.DateTimeFormat('sv-SE', { timeZone: ZONE });
const wochentag = new Intl.DateTimeFormat('de-DE', { timeZone: ZONE, weekday: 'short' });
const datum = new Intl.DateTimeFormat('de-DE', {
  timeZone: ZONE,
  day: 'numeric',
  month: 'numeric',
});
const uhr = new Intl.DateTimeFormat('de-DE', {
  timeZone: ZONE,
  hour: '2-digit',
  minute: '2-digit',
});

/** Kinds of performance worth naming in the strip; others read „Nächste Vorstellung“. */
const BESONDERS = /premiere|uraufführung|wiederaufnahme|erstaufführung|letzte/i;

/**
 * The strip from the dates (spec 7.5): the next performance, „Heute“ on its day and „Heute zum
 * letzten Mal“ on the last one; with `kartenstatus` also „Restkarten“ or „Ausverkauft“.
 * `termine` are the upcoming ones, sorted; null without any.
 */
export function einblendungAusTerminen(
  termine: TerminKurz[],
  jetzt: Date,
  kartenstatus: boolean,
): string | null {
  const t = termine[0];
  if (!t) return null;
  const b = new Date(t.beginn);
  const heute = tag.format(b) === tag.format(jetzt);
  const zeit = uhr.format(b);
  let text: string;
  if (heute && termine.length === 1) text = `Heute zum letzten Mal · ${zeit}`;
  else if (heute) text = `Heute · ${zeit}`;
  else {
    const art =
      t.terminart && BESONDERS.test(t.terminart) ? t.terminart.trim() : 'Nächste Vorstellung';
    text = `${art} ${wochentag.format(b).replace('.', '')} ${datum.format(b)} · ${zeit}`;
  }
  if (kartenstatus && t.kartenstatus) text += ` · ${t.kartenstatus}`;
  return text.length > EINBLENDUNG_MAX ? `${text.slice(0, EINBLENDUNG_MAX - 1)}…` : text;
}

/**
 * Last day of a campaign (spec 7.5): the earliest of its own end, the day of the last
 * performance and the end of the rights. null = open (none of them known).
 */
export function letzterTag(
  ende: string | null,
  letzteVorstellung: string | null,
  rechteBis: string | null,
): string | null {
  const tage = [ende, letzteVorstellung, rechteBis].filter((d): d is string => d !== null);
  return tage.length === 0 ? null : tage.reduce((a, b) => (b < a ? b : a));
}

/** Why a campaign ends on its last day; on a tie own end before performance before rights. */
export function endeGrund(
  ende: string | null,
  letzteVorstellung: string | null,
  rechteBis: string | null,
): 'ende' | 'vorstellung' | 'rechte' | null {
  const tagEnde = letzterTag(ende, letzteVorstellung, rechteBis);
  if (!tagEnde) return null;
  if (ende === tagEnde) return 'ende';
  if (letzteVorstellung === tagEnde) return 'vorstellung';
  return 'rechte';
}

/** Local date (YYYY-MM-DD) of a time in Europe/Berlin. */
export function ortsTag(d: Date): string {
  return tag.format(d);
}
