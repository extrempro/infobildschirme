import { describe, expect, it } from 'vitest';
import { tageAusFormular } from './tage.ts';

const form = (eintraege: [string, string][]) => {
  const f = new FormData();
  for (const [k, v] of eintraege) f.append(k, v);
  return f;
};

describe('tageAusFormular', () => {
  it('kennt Vorgaben und einzelne Tage', () => {
    expect(tageAusFormular(form([]))).toEqual([1, 2, 3, 4, 5, 6, 7]);
    expect(tageAusFormular(form([['tage_wahl', 'mofr']]))).toEqual([1, 2, 3, 4, 5]);
    expect(tageAusFormular(form([['tage_wahl', 'saso']]))).toEqual([6, 7]);
    expect(
      tageAusFormular(
        form([
          ['tage_wahl', 'einzeln'],
          ['tag', '5'],
          ['tag', '2'],
          ['tag', '9'],
          ['tag', '2'],
        ]),
      ),
    ).toEqual([2, 5]);
    expect(tageAusFormular(form([['tage_wahl', 'einzeln']]))).toEqual({
      fehler: 'Wähle mindestens einen Tag.',
    });
  });
});
