import { describe, expect, it } from 'vitest';
import { istVorschau, jetzt, versatzAus } from './uhr.ts';

describe('Uhr', () => {
  it('läuft ohne Vorschau mit der Systemzeit', () => {
    expect(istVorschau).toBe(false);
    expect(Math.abs(jetzt().getTime() - Date.now())).toBeLessThan(50);
  });

  it('liest den Startzeitpunkt der Vorschau aus ?zeit=', () => {
    const v = versatzAus('?zeit=2030-01-01T10:00:00.000Z');
    expect(Math.abs(Date.now() + v - Date.parse('2030-01-01T10:00:00.000Z'))).toBeLessThan(50);
    expect(versatzAus('?zeit=quatsch')).toBe(0);
    expect(versatzAus('')).toBe(0);
  });
});
