import { describe, expect, it } from 'vitest';
import { gaesteMischen, mitnutzungAktiv, type Mitnutzung } from './mitnutzung.ts';

const m = (x: Partial<Mitnutzung> = {}): Mitnutzung => ({
  id: '00000000-0000-4000-8000-000000000001',
  playlist: '00000000-0000-4000-8000-000000000002',
  tage: [1, 2, 3, 4, 5],
  von: '08:00',
  bis: '16:00',
  haeufigkeit: 3,
  ...x,
});

describe('Mitnutzung', () => {
  it('Zeitfenster in der Zeitzone des Bildschirms', () => {
    const tz = 'Europe/Berlin';
    // Wednesday 13.01.2027, UTC+1
    expect(mitnutzungAktiv(m(), new Date('2027-01-13T07:00:00Z'), tz)).toBe(true); // 08:00
    expect(mitnutzungAktiv(m(), new Date('2027-01-13T06:59:00Z'), tz)).toBe(false);
    expect(mitnutzungAktiv(m(), new Date('2027-01-13T15:00:00Z'), tz)).toBe(false); // 16:00
    expect(mitnutzungAktiv(m(), new Date('2027-01-16T10:00:00Z'), tz)).toBe(false); // Saturday
    expect(mitnutzungAktiv(m({ bis: '24:00' }), new Date('2027-01-13T22:59:00Z'), tz)).toBe(true);
  });

  it('mischt jede n-te Folie und zeigt jeden Gast einmal', () => {
    expect(gaesteMischen<number | string>([1, 2, 3, 4], ['a', 'b'], 3)).toEqual([
      1,
      2,
      'a',
      3,
      4,
      'b',
    ]);
    expect(gaesteMischen<number | string>([1, 2], ['a', 'b', 'c'], 2)).toEqual([
      1,
      'a',
      2,
      'b',
      1,
      'c',
      2,
      'a',
    ]);
    expect(gaesteMischen<string>([], ['a'], 3)).toEqual(['a']);
    expect(gaesteMischen([1], [], 3)).toEqual([1]);
    expect(
      gaesteMischen(
        [1],
        Array.from({ length: 200 }, (_, i) => i),
        2,
      ),
    ).toHaveLength(100);
  });
});
