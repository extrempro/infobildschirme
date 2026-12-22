import { describe, expect, it } from 'vitest';
import { meldungText, abrufDauer } from './format.ts';

describe('meldungText', () => {
  const jetzt = new Date('2026-12-15T16:00:00Z');
  it('heute, dieses Jahr, anderes Jahr', () => {
    expect(meldungText('2026-12-15T16:53:00Z', jetzt)).toBe('heute, 17:53');
    expect(meldungText('2026-12-14T08:05:00Z', jetzt)).toBe('14.12., 09:05');
    expect(meldungText('2025-12-31T22:30:00Z', jetzt)).toBe('31.12.2025, 23:30');
  });
});

describe('abrufDauer', () => {
  it('zeigt Sekunden mit einer Stelle, ab einer Minute Minuten (0.133.5)', () => {
    expect(abrufDauer(null)).toBe('–');
    expect(abrufDauer(840)).toBe('0,8 s');
    expect(abrufDauer(12_440)).toBe('12,4 s');
    expect(abrufDauer(65_000)).toBe('1 Min. 5 s');
  });
});
