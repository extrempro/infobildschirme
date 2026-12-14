import { describe, expect, it } from 'vitest';
import { bisText, endeteText, ortText, wann } from './hinweis-text.ts';

// Monday, 14.12.2026, 18:04 in Berlin (UTC+1)
const jetzt = new Date('2026-12-14T17:04:00Z');

describe('Hinweise in Worten', () => {
  it('Zeitpunkt relativ zu heute', () => {
    expect(wann('2026-12-14T17:04:00Z', jetzt)).toBe('heute 18:04');
    expect(wann('2026-12-15T08:00:00Z', jetzt)).toBe('morgen 9:00');
    expect(wann('2026-12-21T08:00:00Z', jetzt)).toBe('Mo 21.12. 9:00');
    expect(wann('2027-01-04T08:00:00Z', jetzt)).toBe('Mo 4.1.2027 9:00');
  });

  it('Mitternacht ist das Ende des Tages davor', () => {
    expect(bisText('2026-12-14T23:00:00Z', jetzt)).toBe('bis heute 24 Uhr');
    expect(bisText('2026-12-15T23:00:00Z', jetzt)).toBe('bis morgen 24 Uhr');
    expect(bisText('2026-12-21T23:00:00Z', jetzt)).toBe('bis Mo 21.12. 24 Uhr');
    expect(bisText('2026-12-14T19:30:00Z', jetzt)).toBe('bis heute 20:30');
    expect(endeteText('2026-12-13T23:00:00Z', jetzt)).toBe('endete gestern 24 Uhr');
  });

  it('Orte und Bildschirme', () => {
    expect(ortText(['Foyer', 'Treppenhaus'], 5)).toBe('Foyer, Treppenhaus · 5 Bildschirme');
    expect(ortText(['Eingang'], 1)).toBe('Eingang · 1 Bildschirm');
  });
});
