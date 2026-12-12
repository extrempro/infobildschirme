import { describe, expect, it } from 'vitest';
import { uhrAbweichung, verlustProzent } from './server.ts';

describe('uhrAbweichung', () => {
  it('rechnet die halbe Latenz heraus', () => {
    expect(uhrAbweichung(10_000, 10_000, 200)).toBe(0.1);
    expect(uhrAbweichung(9_900, 10_000, 200)).toBe(0);
  });
  it('Vorzeichen: vorgehend positiv, nachgehend negativ', () => {
    expect(uhrAbweichung(75_000, 10_000)).toBe(65);
    expect(uhrAbweichung(10_000, 75_000)).toBe(-65);
  });
});

describe('verlustProzent', () => {
  it('erst ab 4 Pings, Anteil ohne Antwort', () => {
    expect(verlustProzent([true, false, true])).toBeUndefined();
    expect(verlustProzent([true, false, true, true])).toBe(25);
    expect(verlustProzent(Array(40).fill(true))).toBe(0);
  });
});
