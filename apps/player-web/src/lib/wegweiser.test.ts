import type { WegweiserSymbol } from '@infobildschirme/manifest';
import { describe, expect, it } from 'vitest';
import { ortsZeit, regelGilt, symbolAn } from './wegweiser.ts';

const TZ = 'Europe/Berlin';
const sym = (s: Partial<WegweiserSymbol>): WegweiserSymbol => ({
  id: 's1',
  art: 'bar',
  seite: 'links',
  zustand: 'plan',
  regeln: [],
  ...s,
});

describe('Wegweiser im Player', () => {
  it('Ortszeit mit Sommerzeit', () => {
    // Saturday 1 August 2026, 16:30 UTC = 18:30 in Berlin
    expect(ortsZeit(new Date('2026-08-01T16:30:00Z'), TZ)).toEqual({ tag: 6, zeit: '18:30' });
    // Sunday 3 January 2027, 23:30 UTC = Monday 00:30
    expect(ortsZeit(new Date('2027-01-03T23:30:00Z'), TZ)).toEqual({ tag: 1, zeit: '00:30' });
  });

  it('Zeitregeln: Tage, Anfang inklusive, Ende exklusive, bis Mitternacht', () => {
    const r = { art: 'zeit' as const, tage: [5, 6], von: '18:00', bis: '24:00' };
    expect(regelGilt(r, new Date('2026-08-01T16:00:00Z'), TZ)).toBe(true); // Sa 18:00
    expect(regelGilt(r, new Date('2026-08-01T15:59:00Z'), TZ)).toBe(false); // Sa 17:59
    expect(regelGilt(r, new Date('2026-08-01T21:59:00Z'), TZ)).toBe(true); // Sa 23:59
    expect(regelGilt(r, new Date('2026-08-02T16:00:00Z'), TZ)).toBe(false); // So
    const z = { art: 'zeit' as const, tage: [6], von: '10:00', bis: '12:00' };
    expect(regelGilt(z, new Date('2026-08-01T10:00:00Z'), TZ)).toBe(false); // 12:00 local
  });

  it('Zeitfenster und Zustände', () => {
    const f = {
      art: 'fenster' as const,
      von: '2026-08-01T17:00:00.000Z',
      bis: '2026-08-01T20:00:00.000Z',
    };
    expect(regelGilt(f, new Date('2026-08-01T17:00:00Z'), TZ)).toBe(true);
    expect(regelGilt(f, new Date('2026-08-01T20:00:00Z'), TZ)).toBe(false);
    const jetzt = new Date('2026-08-01T18:00:00Z');
    expect(symbolAn(sym({ zustand: 'an' }), jetzt, TZ)).toBe(true);
    expect(symbolAn(sym({ zustand: 'aus', regeln: [f] }), jetzt, TZ)).toBe(false);
    expect(symbolAn(sym({ regeln: [f] }), jetzt, TZ)).toBe(true);
    expect(symbolAn(sym({ regeln: [] }), jetzt, TZ)).toBe(false);
  });
});
