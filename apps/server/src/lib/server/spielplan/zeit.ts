// Times of the Spielplan-API are local times in Europe/Berlin without offset
// ("2026-12-05 16:30:00"). Stored as UTC.
import { ortszeit } from '@infobildschirme/schedule';

const ZONE = 'Europe/Berlin';
const FORM = /^(\d{4})-(\d{2})-(\d{2}) (\d{2}):(\d{2}):(\d{2})$/;

function alsUtcMs(datum: string, minute: number): number {
  const [j, m, t] = datum.split('-').map(Number) as [number, number, number];
  return Date.UTC(j, m - 1, t, Math.floor(minute / 60), minute % 60);
}

/**
 * UTC moment of a local time in Europe/Berlin; null for an invalid value. In the hour that
 * does not exist (clocks forward) the time moves on by the gap; in the hour that exists twice
 * (clocks back) the first one counts.
 */
export function berlinZuUtc(wert: string, zone = ZONE): Date | null {
  const m = FORM.exec(wert);
  if (!m) return null;
  const [, j, mo, t, h, mi, s] = m.map(Number) as number[];
  const gewollt = Date.UTC(j!, mo! - 1, t!, h!, mi!, s!);
  const probe = new Date(gewollt);
  if (
    probe.getUTCFullYear() !== j ||
    probe.getUTCMonth() !== mo! - 1 ||
    probe.getUTCDate() !== t ||
    h! > 23 ||
    mi! > 59 ||
    s! > 59
  ) {
    return null;
  }
  const versatz = (ms: number) => {
    const o = ortszeit(new Date(ms), zone);
    return alsUtcMs(o.datum, o.minute) - Math.floor(ms / 60000) * 60000;
  };
  // Offset before and after: the earlier one wins in the doubled hour.
  const v1 = versatz(gewollt - versatz(gewollt));
  const v2 = versatz(gewollt - 3 * 3600_000);
  const kandidaten = [gewollt - v2, gewollt - v1].filter((ms) => {
    const o = ortszeit(new Date(ms), zone);
    return alsUtcMs(o.datum, o.minute) + s! * 1000 === gewollt;
  });
  if (kandidaten.length > 0) return new Date(Math.min(...kandidaten));
  // Gap: no local time matches; take the later offset (moves forward).
  return new Date(gewollt - Math.min(v1, v2));
}
