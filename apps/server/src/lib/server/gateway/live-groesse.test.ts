import { describe, expect, it } from 'vitest';
import {
  LIVE_GRENZE,
  LIVE_GRENZE_ALT,
  LIVE_WARNUNG_AB,
  liveGroesseWarnung,
} from './live-groesse.ts';

describe('liveGroesseWarnung', () => {
  const id = '00000000-0000-4000-8000-000000000001';

  it('schweigt bei kleinen Live-Daten', () => {
    expect(liveGroesseWarnung(id, LIVE_WARNUNG_AB - 1, 0, new Map())).toBeNull();
  });

  it('warnt nahe und über den Grenzen, höchstens einmal je Stunde und Player', () => {
    const gemeldet = new Map<string, number>();
    expect(liveGroesseWarnung(id, LIVE_WARNUNG_AB, 0, gemeldet)).toContain('nahe der Grenze');
    expect(liveGroesseWarnung(id, LIVE_GRENZE_ALT + 1, 59 * 60_000, gemeldet)).toBeNull();
    expect(liveGroesseWarnung(id, LIVE_GRENZE_ALT + 1, 60 * 60_000, gemeldet)).toContain(
      'über der Grenze von Agents bis 0.133.4',
    );
    // another player is warned on its own
    expect(
      liveGroesseWarnung('00000000-0000-4000-8000-000000000002', LIVE_GRENZE + 1, 0, gemeldet),
    ).toContain('über der Grenze aller Agents');
  });
});
