import { describe, expect, it } from 'vitest';
import { IDLE_MS, MAX_MS, cookieOptions, safeReturnPath } from './sessions.ts';

describe('safeReturnPath', () => {
  it('lässt interne Pfade zu', () => {
    expect(safeReturnPath('/verwaltung/benutzer?x=1')).toBe('/verwaltung/benutzer?x=1');
  });

  it('verhindert offene Weiterleitungen', () => {
    for (const bad of [
      'https://example.com',
      '//example.com',
      '/\\example.com',
      'verwaltung',
      '',
      null,
      '/a\nb',
    ]) {
      expect(safeReturnPath(bad)).toBe('/');
    }
  });

  it('führt nicht zurück auf die Anmeldung', () => {
    expect(safeReturnPath('/anmelden?weiter=/x')).toBe('/');
    expect(safeReturnPath('/abmelden')).toBe('/');
  });
});

describe('Sitzungen', () => {
  it('30 Minuten Leerlauf, höchstens 8 Stunden', () => {
    expect(IDLE_MS).toBe(30 * 60_000);
    expect(MAX_MS).toBe(8 * 3600_000);
  });

  it('Cookies sind HttpOnly, Secure und SameSite=Lax', () => {
    expect(cookieOptions()).toEqual({ path: '/', httpOnly: true, secure: true, sameSite: 'lax' });
    expect(cookieOptions(60).maxAge).toBe(60);
  });
});
