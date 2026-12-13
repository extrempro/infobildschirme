import { describe, expect, it } from 'vitest';
import { farbeLesen, farbVorschlag, kontrastText, kontrastZuWeiss } from './farben.ts';

describe('Farben', () => {
  it('liest #rrggbb, Kontrast als Text (abgerundet, nie geschönt)', () => {
    expect(farbeLesen('2F5BD3')).toBe('#2f5bd3');
    expect(farbeLesen(' #b4530b ')).toBe('#b4530b');
    expect(farbeLesen('orange')).toBeNull();
    expect(kontrastText(4.49)).toBe('4,4 : 1');
    expect(kontrastText(kontrastZuWeiss('#000000'))).toBe('21,0 : 1');
  });

  it('schlägt für zu helle Farben eine dunklere im selben Ton vor', () => {
    expect(farbVorschlag('#2f5bd3')).toBeNull();
    for (const hell of ['#ffd700', '#f5a623', '#7fdbff', '#ff69b4', '#eeeeee']) {
      const v = farbVorschlag(hell)!;
      expect(v).toMatch(/^#[0-9a-f]{6}$/);
      expect(kontrastZuWeiss(v)).toBeGreaterThanOrEqual(4.5);
      // the lightest such: not much darker than needed
      expect(kontrastZuWeiss(v)).toBeLessThan(6);
    }
    // same hue: a yellow stays more red+green than blue
    const gelb = farbVorschlag('#ffd700')!;
    const [r, g, b] = [1, 3, 5].map((i) => parseInt(gelb.slice(i, i + 2), 16));
    expect(Math.min(r!, g!)).toBeGreaterThan(b!);
  });
});
