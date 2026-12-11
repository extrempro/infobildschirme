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
