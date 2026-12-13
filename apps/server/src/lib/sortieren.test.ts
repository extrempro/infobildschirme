import { describe, expect, it } from 'vitest';
import { verschoben, versatz, zielIndex } from './sortieren.ts';

describe('Live-Sortieren', () => {
  it('Ziel aus gezogenen Zeilen, innerhalb der Liste', () => {
    expect(zielIndex(2, 0, 60, 5)).toBe(2);
    expect(zielIndex(2, 29, 60, 5)).toBe(2);
    expect(zielIndex(2, 31, 60, 5)).toBe(3);
    expect(zielIndex(2, -130, 60, 5)).toBe(0);
    expect(zielIndex(2, 1000, 60, 5)).toBe(4);
    expect(zielIndex(1, 50, 0, 5)).toBe(1);
  });
  it('verschiebt einen Eintrag', () => {
    expect(verschoben(['a', 'b', 'c', 'd'], 0, 2)).toEqual(['b', 'c', 'a', 'd']);
    expect(verschoben(['a', 'b', 'c', 'd'], 3, 0)).toEqual(['d', 'a', 'b', 'c']);
    expect(verschoben(['a', 'b'], 1, 1)).toEqual(['a', 'b']);
    expect(verschoben(['a', 'b'], 5, 0)).toEqual(['a', 'b']);
  });
  it('die anderen Zeilen rutschen zur Seite', () => {
    // b (1) dragged to 3: c and d move up
    expect([0, 1, 2, 3, 4].map((i) => versatz(i, 1, 3))).toEqual([0, 0, -1, -1, 0]);
    // d (3) dragged to 0: a, b, c move down
    expect([0, 1, 2, 3, 4].map((i) => versatz(i, 3, 0))).toEqual([1, 1, 1, 0, 0]);
    expect([0, 1, 2].map((i) => versatz(i, 1, 1))).toEqual([0, 0, 0]);
  });
});
