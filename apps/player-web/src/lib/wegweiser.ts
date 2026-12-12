// Wayfinding view (from 0.57.0): which symbols are on at a given moment. The server has
// already applied switching by hand and the differences of this screen; rules by time of
// day and time windows are evaluated here, in the screen's time zone – also offline.
import type { Wegweiser, WegweiserRegel, WegweiserSymbol } from '@infobildschirme/manifest';

const TAGE: Record<string, number> = { Mon: 1, Tue: 2, Wed: 3, Thu: 4, Fri: 5, Sat: 6, Sun: 7 };

/** Local weekday (1 = Monday) and „HH:MM“. */
export function ortsZeit(jetzt: Date, zeitzone: string): { tag: number; zeit: string } {
  const teile = new Intl.DateTimeFormat('en-GB', {
    timeZone: zeitzone,
    weekday: 'short',
    hour: '2-digit',
    minute: '2-digit',
    hourCycle: 'h23',
  }).formatToParts(jetzt);
  const t = (art: string) => teile.find((x) => x.type === art)?.value ?? '';
  return { tag: TAGE[t('weekday')] ?? 1, zeit: `${t('hour')}:${t('minute')}` };
}

export function regelGilt(r: WegweiserRegel, jetzt: Date, zeitzone: string): boolean {
  if (r.art === 'fenster') {
    const t = jetzt.getTime();
    return Date.parse(r.von) <= t && t < Date.parse(r.bis);
  }
  const o = ortsZeit(jetzt, zeitzone);
  return r.tage.includes(o.tag) && r.von <= o.zeit && o.zeit < r.bis;
}

export function symbolAn(s: WegweiserSymbol, jetzt: Date, zeitzone: string): boolean {
  if (s.zustand === 'an') return true;
  if (s.zustand === 'aus') return false;
  return s.regeln.some((r) => regelGilt(r, jetzt, zeitzone));
}

/** Changes whenever a symbol switches; the view only redraws then. */
export function wegweiserSchluessel(w: Wegweiser, jetzt: Date, zeitzone: string): string {
  return w.ebenen
    .flatMap((e) => e.symbole.map((s) => (symbolAn(s, jetzt, zeitzone) ? '1' : '0')))
    .join('');
}
