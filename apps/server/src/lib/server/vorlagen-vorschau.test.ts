import { describe, expect, it } from 'vitest';
import { konfigLesen, konfigText, type Konfig } from './vorlagen-vorschau.ts';

const P = '00000000-0000-4000-8000-000000000001';

describe('Einstellungen der Vorschau im Pfad', () => {
  it('kommen unverändert zurück', () => {
    const fokus: Konfig = { v: 'fokus', p: P, t: 60, b: true, s: false };
    const monat: Konfig = { v: 'monat' };
    expect(konfigLesen(konfigText(fokus))).toEqual(fokus);
    expect(konfigLesen(konfigText(monat))).toEqual(monat);
    expect(konfigText(fokus)).toMatch(/^[A-Za-z0-9_-]+$/);
  });
  it('lehnt Unbekanntes, Ungültiges und Überlanges ab', () => {
    const t = (x: unknown) => Buffer.from(JSON.stringify(x)).toString('base64url');
    expect(konfigLesen(t({ v: 'fokus', p: 'x', t: 3, b: true, s: true }))).toBeNull();
    expect(konfigLesen(t({ v: 'fokus', p: P, t: 7, b: true, s: true }))).toBeNull();
    expect(konfigLesen(t({ v: 'monat', mehr: 1 }))).toBeNull();
    expect(konfigLesen(t({ v: 'heute', o: null }))).toBeNull();
    expect(konfigLesen(t({ v: 'woche' }))).toBeNull();
    expect(konfigLesen('kein json!')).toBeNull();
    expect(konfigLesen('a'.repeat(601))).toBeNull();
  });
});
