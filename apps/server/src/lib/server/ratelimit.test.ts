import { describe, expect, it } from 'vitest';
import { RateLimiter, limitFromEnv } from './ratelimit.ts';

describe('RateLimiter', () => {
  it('lässt bis zum Limit durch und sperrt danach bis zum Ende des Fensters', () => {
    let t = 0;
    const l = new RateLimiter(2, 1000, () => t);
    expect(l.hit('a')).toBe(true);
    expect(l.hit('a')).toBe(true);
    expect(l.hit('a')).toBe(false);
    expect(l.hit('b')).toBe(true);
    t = 1000;
    expect(l.hit('a')).toBe(true);
  });

  it('lässt sich zurücksetzen', () => {
    const l = new RateLimiter(1, 1000, () => 0);
    l.hit('a');
    l.reset('a');
    expect(l.hit('a')).toBe(true);
  });
});

describe('limitFromEnv', () => {
  it('nimmt positive ganze Zahlen, sonst die Vorgabe', () => {
    expect(limitFromEnv('X', 5, { X: '50' })).toBe(50);
    expect(limitFromEnv('X', 5, { X: '0' })).toBe(5);
    expect(limitFromEnv('X', 5, { X: 'viel' })).toBe(5);
    expect(limitFromEnv('X', 5, {})).toBe(5);
  });
});
