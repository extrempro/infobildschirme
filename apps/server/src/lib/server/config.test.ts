import { describe, expect, it } from 'vitest';
import { connectionString, databaseUrl, readSetting, requireSetting } from './config.ts';

describe('readSetting', () => {
  it('liest den Wert aus der Umgebung', () => {
    expect(readSetting('X', { X: 'wert' })).toBe('wert');
  });

  it('bevorzugt eine Datei aus <NAME>_FILE und entfernt Leerraum', () => {
    const read = (p: string) => (p === '/run/secrets/x' ? 'geheim\n' : '');
    expect(readSetting('X', { X: 'env', X_FILE: '/run/secrets/x' }, read)).toBe('geheim');
  });

  it('behandelt leere Werte und leere Dateien als nicht gesetzt', () => {
    expect(readSetting('X', { X: '' })).toBeUndefined();
    expect(readSetting('X', { X_FILE: '/leer' }, () => '\n')).toBeUndefined();
  });

  it('wirft bei fehlender Pflichteinstellung', () => {
    expect(() => requireSetting('FEHLT', {})).toThrow('Einstellung FEHLT fehlt');
  });
});

describe('connectionString', () => {
  it('fügt das Passwort aus dem Secret ein und kodiert Sonderzeichen', () => {
    const url = connectionString('postgres://app@db:5432/signage', 'p@ss/wort');
    expect(new URL(url).password).toBe('p%40ss%2Fwort');
    expect(url).toContain('@db:5432/signage');
  });

  it('behält ein Passwort aus der URL', () => {
    expect(connectionString('postgres://app:alt@db/signage', 'neu')).toContain('app:alt@');
  });

  it('lehnt andere Protokolle ab', () => {
    expect(() => connectionString('mysql://db/x')).toThrow(/postgres/);
  });

  it('baut die URL aus URL und Passwort-Variable', () => {
    const url = databaseUrl('DATABASE', {
      DATABASE_URL: 'postgres://app@db/signage',
      DATABASE_PASSWORD: 'pw',
    });
    expect(url).toBe('postgres://app:pw@db/signage');
  });
});
