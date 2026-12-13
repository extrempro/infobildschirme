import { describe, expect, it } from 'vitest';
import { kuerzelAusName } from './kuerzel.ts';

describe('kuerzelAusName', () => {
  it('Umlaute, Leerzeichen, Ränder', () => {
    expect(kuerzelAusName('Standort Ü-Nord')).toBe('standort-ue-nord');
    expect(kuerzelAusName('  --A  ')).toBe('a');
    expect(kuerzelAusName('Straße 7')).toBe('strasse-7');
  });
  it('höchstens 32 Zeichen, ohne Bindestrich am Ende', () => {
    expect(kuerzelAusName('a'.repeat(31) + ' b')).toBe('a'.repeat(31));
  });
  it('mit Buchstabe am Anfang (Bereiche)', () => {
    expect(kuerzelAusName('3 Bereich D', true)).toBe('bereich-d');
    expect(kuerzelAusName('3 Bereich D')).toBe('3-bereich-d');
  });
});
