import { describe, expect, it } from 'vitest';
import { istInfoTaste, uhrText, uhrzeitKurz, ZUSTAND } from './info.ts';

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

describe('uhrzeitKurz', () => {
  it('Uhrzeit in Berlin', () => {
    expect(uhrzeitKurz('2026-12-08T17:05:00Z')).toBe('18:05');
    expect(uhrzeitKurz(undefined)).toBe('');
    expect(uhrzeitKurz('kaputt')).toBe('');
  });
});

describe('ZUSTAND', () => {
  it('hat für jeden Zustand Zeichen und Namen', () => {
    expect(Object.keys(ZUSTAND).sort()).toEqual(['fehler', 'offen', 'ok', 'warnung']);
    for (const z of Object.values(ZUSTAND)) {
      expect(z.zeichen).not.toBe('');
      expect(z.name).not.toBe('');
    }
  });
});
