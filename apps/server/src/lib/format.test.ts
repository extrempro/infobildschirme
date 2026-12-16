import { describe, expect, it } from 'vitest';
import { meldungText } from './format.ts';

describe('meldungText', () => {
  const jetzt = new Date('2026-12-15T16:00:00Z');
  it('heute, dieses Jahr, anderes Jahr', () => {
    expect(meldungText('2026-12-15T16:53:00Z', jetzt)).toBe('heute, 17:53');
    expect(meldungText('2026-12-14T08:05:00Z', jetzt)).toBe('14.12., 09:05');
    expect(meldungText('2025-12-31T22:30:00Z', jetzt)).toBe('31.12.2025, 23:30');
  });
});
