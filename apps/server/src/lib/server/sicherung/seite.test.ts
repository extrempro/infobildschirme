import { describe, expect, it } from 'vitest';
import { datumErlaubt } from './seite.ts';

describe('datumErlaubt', () => {
  it('heute gilt auch am frühen Morgen (vor 12 Uhr UTC)', () => {
    const frueh = new Date('2026-12-11T05:00:00Z');
    expect(datumErlaubt('2026-12-11', frueh)).toBe(true);
    expect(datumErlaubt('2026-12-10', frueh)).toBe(true);
    expect(datumErlaubt('2026-12-12', frueh)).toBe(false);
  });
  it('kurz nach Mitternacht in Berlin ist schon der neue Tag', () => {
    expect(datumErlaubt('2026-12-12', new Date('2026-12-11T23:30:00Z'))).toBe(true);
  });
  it('kein gültiges Datum', () => {
    expect(datumErlaubt('2026-13-01', new Date())).toBe(false);
    expect(datumErlaubt('gestern', new Date())).toBe(false);
  });
});
