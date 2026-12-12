import { describe, expect, it } from 'vitest';
import { uhrAbweichung } from './server.ts';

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
