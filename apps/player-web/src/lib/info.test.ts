import { describe, expect, it } from 'vitest';
import { istInfoTaste, seitText, uhrHinweis, uhrText, verbindungText } from './info.ts';

describe('istInfoTaste', () => {
  it('erkennt Strg+Alt+I, auch als AltGr und mit Großbuchstabe', () => {
    expect(istInfoTaste({ ctrlKey: true, altKey: true, key: 'i', code: 'KeyI' })).toBe(true);
    expect(istInfoTaste({ ctrlKey: true, altKey: true, key: 'I', code: '' })).toBe(true);
    expect(istInfoTaste({ ctrlKey: true, altKey: true, key: '⁄', code: 'KeyI' })).toBe(true);
  });
  it('ignoriert andere Kombinationen', () => {
    expect(istInfoTaste({ ctrlKey: true, altKey: false, key: 'i', code: 'KeyI' })).toBe(false);
    expect(istInfoTaste({ ctrlKey: false, altKey: true, key: 'i', code: 'KeyI' })).toBe(false);
    expect(istInfoTaste({ ctrlKey: true, altKey: true, key: 'o', code: 'KeyO' })).toBe(false);
  });
});

describe('seitText', () => {
  const jetzt = new Date('2026-01-23T18:07:30Z');
  it('zeigt Uhrzeit in Berlin und Dauer', () => {
    expect(seitText('2026-01-23T18:04:00Z', jetzt)).toBe('seit 19:04 (3 Min.)');
    expect(seitText('2026-01-23T18:07:00Z', jetzt)).toBe('seit 19:07 (gerade eben)');
    expect(seitText('2026-01-23T15:00:00Z', jetzt)).toBe('seit 16:00 (3 Std. 7 Min.)');
  });
  it('Sommerzeit', () => {
    expect(seitText('2026-07-01T10:00:00Z', new Date('2026-07-01T10:00:10Z'))).toBe(
      'seit 12:00 (gerade eben)',
    );
  });
  it('leer ohne oder mit ungültiger Zeit', () => {
    expect(seitText(undefined, jetzt)).toBe('');
    expect(seitText('kaputt', jetzt)).toBe('');
  });
});

describe('verbindungText', () => {
  it('beschreibt den Zustand in Worten', () => {
    expect(verbindungText({ gekoppelt: true, verbunden: true })).toBe('Verbunden mit dem Server');
    expect(verbindungText({ gekoppelt: false, verbunden: false })).toBe('Wartet auf Kopplung');
    expect(verbindungText({ gekoppelt: false, verbunden: false, fehler: 'x' })).toBe(
      'Server nicht erreicht',
    );
    expect(verbindungText({ gekoppelt: true, verbunden: false })).toBe('Nicht verbunden');
  });
});

describe('uhrText', () => {
  it('zeigt Datum und Uhrzeit in Berlin mit Abgleich', () => {
    expect(uhrText('2026-12-08T17:05:00Z', true)).toBe('08.12.2026 18:05 · synchronisiert');
    expect(uhrText('2025-01-01T00:12:00Z', false)).toBe('01.01.2025 01:12 · nicht synchronisiert');
    expect(uhrText('2026-07-01T10:00:00Z', true)).toBe('01.07.2026 12:00 · synchronisiert');
  });
  it('unbekannt ohne Zeit', () => {
    expect(uhrText(undefined, true)).toBe('unbekannt');
    expect(uhrText('kaputt', true)).toBe('unbekannt');
  });
});

describe('uhrHinweis', () => {
  it('nur bei Zertifikatsfehler und ungestellter Uhr', () => {
    const z = 'Zertifikat des Servers ungültig oder nicht vertrauenswürdig';
    expect(uhrHinweis({ synchronisiert: false, fehler: z })).toBe('Uhrzeit prüfen (NTP, UDP 123)');
    expect(uhrHinweis({ synchronisiert: true, fehler: z })).toBe('');
    expect(
      uhrHinweis({ synchronisiert: false, fehler: 'Server-Adresse nicht auflösbar (DNS)' }),
    ).toBe('');
    expect(uhrHinweis({ synchronisiert: false })).toBe('');
  });
});
