// Campaigns (spec 7.5), shared by the server and the player: the strip under the trailer,
// the effective end and whether a campaign plays at a moment. Pure functions, times in
// Europe/Berlin (the only zone of the screens).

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

/** Local date and minutes after midnight of a time in Europe/Berlin. */
function ortsZeit(d: Date): { tag: string; minuten: number } {
  const t = Object.fromEntries(
    new Intl.DateTimeFormat('sv-SE', {
      timeZone: ZONE,
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
      hourCycle: 'h23',
    })
      .formatToParts(d)
      .map((p) => [p.type, p.value]),
  );
  return {
    tag: `${t.year}-${t.month}-${t.day}`,
    minuten: Number(t.hour) * 60 + Number(t.minute),
  };
}

/** Time of day of a campaign: all day, from 16:00, or in the 2 hours before a performance. */
export type KampagnenTageszeit = 'ganztags' | 'ab16' | 'vor_vorstellung';
export const AB16_MINUTEN = 16 * 60;
export const VOR_VORSTELLUNG_MS = 2 * 3_600_000;

/**
 * Whether a campaign plays at `jetzt` (spec 7.5): from `ab` (publishing or the night after),
 * on the days `von`…`bis` (local, `bis` null = open) and in its time of day.
 */
export function kampagneLaeuft(
  k: { ab: string; von: string; bis: string | null; tageszeit: KampagnenTageszeit },
  termine: readonly { beginn: string }[],
  jetzt: Date,
): boolean {
  if (jetzt.getTime() < new Date(k.ab).getTime()) return false;
  const o = ortsZeit(jetzt);
  if (o.tag < k.von || (k.bis !== null && o.tag > k.bis)) return false;
  if (k.tageszeit === 'ab16') return o.minuten >= AB16_MINUTEN;
  if (k.tageszeit === 'vor_vorstellung') {
    const t = jetzt.getTime();
    return termine.some((x) => {
      const b = new Date(x.beginn).getTime();
      return t >= b - VOR_VORSTELLUNG_MS && t < b;
    });
  }
  return true;
}

/**
 * Where campaign slides go in a playlist of `anzahl` slides for „every n-th slide“: after
 * every (n − 1) slides, at least once per round, spread evenly (positions after which to insert,
 * 0-based). Empty for an empty playlist.
 */
export function kampagnenPlaetze(anzahl: number, haeufigkeit: number): number[] {
  if (anzahl <= 0) return [];
  const k = Math.max(1, Math.round(anzahl / Math.max(1, haeufigkeit - 1)));
  return Array.from({ length: k }, (_, j) => Math.floor(((j + 1) * anzahl) / k) - 1);
}
