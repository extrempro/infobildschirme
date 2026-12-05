// Wall-clock helpers: schedules are written in local time (Europe/Berlin), the clock runs in UTC.

/** ISO weekday, 1 = Monday … 7 = Sunday. */
export type Wochentag = 1 | 2 | 3 | 4 | 5 | 6 | 7;

export const ALLE_TAGE: readonly Wochentag[] = [1, 2, 3, 4, 5, 6, 7];
export const MINUTEN_PRO_TAG = 1440;
export const MINUTEN_PRO_WOCHE = 7 * MINUTEN_PRO_TAG;

export interface Ortszeit {
  /** Local date, YYYY-MM-DD. */
  datum: string;
  tag: Wochentag;
  /** Minutes since local midnight, 0…1439. */
  minute: number;
}

const UHRZEIT = /^([01][0-9]|2[0-3]):([0-5][0-9])$/;
const DATUM = /^\d{4}-(0[1-9]|1[0-2])-(0[1-9]|[12][0-9]|3[01])$/;
const WOCHENTAGE: Record<string, Wochentag> = {
  Mon: 1,
  Tue: 2,
  Wed: 3,
  Thu: 4,
  Fri: 5,
  Sat: 6,
  Sun: 7,
};

const formate = new Map<string, Intl.DateTimeFormat>();

function format(zeitzone: string): Intl.DateTimeFormat {
  let f = formate.get(zeitzone);
  if (!f) {
    f = new Intl.DateTimeFormat('en-US', {
      timeZone: zeitzone,
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
      weekday: 'short',
      hourCycle: 'h23',
    });
    formate.set(zeitzone, f);
  }
  return f;
}

/** Local date, weekday and minute of a moment in the given time zone. */
export function ortszeit(zeitpunkt: Date, zeitzone: string): Ortszeit {
  const teile: Record<string, string> = {};
  for (const t of format(zeitzone).formatToParts(zeitpunkt)) teile[t.type] = t.value;
  const tag = WOCHENTAGE[teile.weekday ?? ''];
  if (!tag) throw new Error(`Unbekannter Wochentag: ${teile.weekday}`);
  return {
    datum: `${teile.year}-${teile.month}-${teile.day}`,
    tag,
    minute: Number(teile.hour) * 60 + Number(teile.minute),
  };
}

export function istUhrzeit(wert: string): boolean {
  return UHRZEIT.test(wert);
}

export function istDatum(wert: string): boolean {
  if (!DATUM.test(wert)) return false;
  const d = new Date(`${wert}T00:00:00Z`);
  return d.toISOString().slice(0, 10) === wert;
}

/**
 * Minutes since midnight for "HH:MM". As the end of a window "24:00" is allowed and
 * means midnight at the end of the day.
 */
export function minuten(uhrzeit: string, alsEnde = false): number {
  if (alsEnde && uhrzeit === '24:00') return MINUTEN_PRO_TAG;
  const m = UHRZEIT.exec(uhrzeit);
  if (!m) throw new Error(`Ungültige Uhrzeit: ${uhrzeit}`);
  return Number(m[1]) * 60 + Number(m[2]);
}

/** Previous weekday (Monday → Sunday). */
export function vortag(tag: Wochentag): Wochentag {
  return (tag === 1 ? 7 : tag - 1) as Wochentag;
}

/** Date one day earlier, YYYY-MM-DD. */
export function vorDatum(datum: string): string {
  const d = new Date(`${datum}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() - 1);
  return d.toISOString().slice(0, 10);
}
