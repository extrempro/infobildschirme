// Live figures for Zabbix slides (spec 8.3): fetched from the agent while such a slide is on the
// screen, kept across slides so a slide never starts empty after the first fetch.
import type { Live } from '@infobildschirme/manifest';
import { liveHolen } from './api.ts';

/** How often a slide on the screen asks again (the server fetches every minute). */
export const LIVE_TAKT_MS = 30_000;

export const live = $state<{ daten: Live | null }>({ daten: null });

let laeuft = 0;

/** Fetches now; keeps the last figures when the agent does not answer. */
export async function liveAktualisieren(): Promise<void> {
  try {
    const d = await liveHolen();
    if (d) live.daten = d;
  } catch {
    // agent busy or restarting: the slide shows the last figures and their time
  }
}

/** While a Zabbix slide is shown; returns the stop. */
export function liveBeobachten(): () => void {
  laeuft++;
  void liveAktualisieren();
  const t = setInterval(() => void liveAktualisieren(), LIVE_TAKT_MS);
  return () => {
    laeuft--;
    clearInterval(t);
  };
}

/** For tests. */
export function liveLaeuft(): number {
  return laeuft;
}
