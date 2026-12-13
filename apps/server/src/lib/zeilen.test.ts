import { describe, expect, it } from 'vitest';
import { kartenKlick } from './zeilen.ts';

// Minimal stand-in for DOM elements (no DOM in the unit tests): `closest` by selector.
const link = { href: '/bildschirme/1' } as HTMLAnchorElement;
const karte = { querySelector: () => link };
const el = (treffer: Record<string, unknown>) =>
  ({
    closest: (sel: string) =>
      sel === '[data-karte]' ? (treffer.karte ?? null) : (treffer.eigen ?? null),
  }) as unknown as Element;
const klick = { button: 0, ctrlKey: false, metaKey: false, defaultPrevented: false };

describe('Ganze Karte klickbar (0.74.1)', () => {
  it('öffnet den Link der Karte, mit Strg oder Mittelklick im neuen Tab', () => {
    expect(kartenKlick(el({ karte }), klick, '')).toEqual({ art: 'oeffnen', link });
    expect(kartenKlick(el({ karte }), { ...klick, ctrlKey: true }, '')).toEqual({
      art: 'neuer-tab',
      link,
    });
    expect(kartenKlick(el({ karte }), { ...klick, button: 1 }, '').art).toBe('neuer-tab');
  });
  it('Knöpfe und Links bleiben eigene Ziele; markierter Text öffnet nichts', () => {
    expect(kartenKlick(el({ karte, eigen: {} }), klick, '').art).toBe('nichts');
    expect(kartenKlick(el({ karte }), klick, 'Treppe').art).toBe('nichts');
    expect(kartenKlick(el({}), klick, '').art).toBe('nichts');
    expect(kartenKlick(el({ karte }), { ...klick, button: 2 }, '').art).toBe('nichts');
    expect(kartenKlick(el({ karte }), { ...klick, defaultPrevented: true }, '').art).toBe('nichts');
    expect(kartenKlick(el({ karte: { querySelector: () => null } }), klick, '').art).toBe('nichts');
  });
});
