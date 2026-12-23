import { describe, expect, it } from 'vitest';
import { istVorschau, jetzt, ringAnteil, versatzAus } from './uhr.ts';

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

  it('füllt den Ring in Sekundenschritten, voll in der letzten Sekunde', () => {
    expect(ringAnteil(0, 11_000)).toBe(0);
    expect(ringAnteil(1003, 11_000)).toBe(10);
    expect(ringAnteil(4996, 11_000)).toBe(50);
    expect(ringAnteil(10_010, 11_000)).toBe(100);
    expect(ringAnteil(99_000, 11_000)).toBe(100);
    expect(ringAnteil(-5, 11_000)).toBe(0);
    // very short slides
    expect(ringAnteil(0, 500)).toBe(0);
    expect(ringAnteil(1000, 500)).toBe(100);
  });
});
