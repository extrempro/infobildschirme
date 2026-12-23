// Clock of the UI. On the player it is the system clock. In the preview of the admin UI
// (path below /vorschau/) the page may start at another moment (?zeit=ISO) and runs on
// from there – the time travel of the schedule (spec 9.1).
const vorschau = typeof location !== 'undefined' && location.pathname.includes('/vorschau/');

export function versatzAus(suche: string): number {
  const z = Date.parse(new URLSearchParams(suche).get('zeit') ?? '');
  return Number.isNaN(z) ? 0 : z - Date.now();
}

const versatz = vorschau ? versatzAus(location.search) : 0;

/** Whether the UI runs in the preview of the admin UI (no device, no agent). */
export const istVorschau = vorschau;

/**
 * Preview with still videos (?standbild, wall of the admin UI): many frames at once must not
 * all decode video. Videos show their first frame and change after their duration.
 */
export const standbild =
  vorschau &&
  typeof location !== 'undefined' &&
  new URLSearchParams(location.search).has('standbild');

export function jetzt(): Date {
  return new Date(Date.now() + versatz);
}

/**
 * Filled share of the ring until the next change in percent, in steps of a second: empty at the
 * start, full in the last second (0.134.2).
 */
export function ringAnteil(vergangenMs: number, dauerMs: number): number {
  const schritte = Math.max(1, Math.ceil(dauerMs / 1000) - 1);
  // timers fire a little early or late: round to the nearest second
  const n = Math.min(schritte, Math.max(0, Math.round(vergangenMs / 1000)));
  return Math.round((n / schritte) * 1000) / 10;
}
