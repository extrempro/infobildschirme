import { describe, expect, it } from 'vitest';
import { UMZUG_ARTEN, UMZUG_NAME, umzugKuerzel } from './umzug.ts';

describe('In anderen Bereich (0.75.0)', () => {
  it('Kürzel und Namen je Art', () => {
    expect(UMZUG_ARTEN.map((a) => [UMZUG_NAME[a], umzugKuerzel(a, 7)])).toEqual([
      ['Medium', expect.stringMatching(/7$/)],
      ['Seite', expect.stringMatching(/7$/)],
      ['Playlist', expect.stringMatching(/7$/)],
      ['Wegweiser', expect.stringMatching(/7$/)],
    ]);
    expect(new Set(UMZUG_ARTEN.map((a) => umzugKuerzel(a, 7))).size).toBe(4);
  });
});
