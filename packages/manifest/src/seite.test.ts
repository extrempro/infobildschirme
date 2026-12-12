import { describe, expect, it } from 'vitest';
import {
  RASTER,
  RASTER_ZONEN,
  seiteFolieSchema,
  zonenAusrichtung,
  zonenGroesse,
  zonenLage,
} from './seite.ts';

const ID = '00000000-0000-4000-8000-000000000001';
const SHA = 'a'.repeat(64);
const text = { art: 'text', oberzeile: null, titel: 'Titel', text: null, hinweis: null };
const fuss = { art: 'fuss', vorstellung: false, uhr: true, adresse: false, logo: true };
const folie = (raster: string, zonen: unknown[]) => ({
  id: ID,
  art: 'seite',
  dauer_ms: 12_000,
  raster,
  zonen,
});

describe('zonenGroesse', () => {
  it('füllt den ganzen Bildschirm, quer und hochkant', () => {
    for (const raster of RASTER) {
      for (const a of ['quer', 'hoch'] as const) {
        const g = zonenGroesse(raster, a);
        expect(g).toHaveLength(RASTER_ZONEN[raster].length);
        const flaeche = g.reduce((s, z) => s + z.breite * z.hoehe, 0);
        expect(Math.abs(flaeche - 1920 * 1080)).toBeLessThan(1920 * 1080 * 0.01);
      }
    }
  });
});

describe('zonenLage', () => {
  it('legt die Zonen lückenlos und ohne Überlappung auf den Bildschirm', () => {
    for (const raster of RASTER) {
      for (const a of ['quer', 'hoch'] as const) {
        const l = zonenLage(raster, a);
        expect(l).toHaveLength(RASTER_ZONEN[raster].length);
        for (const z of l) {
          expect(z.links + z.breite).toBeLessThanOrEqual(1.0001);
          expect(z.oben + z.hoehe).toBeLessThanOrEqual(1.0001);
        }
        const flaeche = l.reduce((s, z) => s + z.breite * z.hoehe, 0);
        expect(flaeche).toBeCloseTo(1, 2);
      }
    }
  });
  it('quer: Seitenleiste rechts, Fuß unten; hochkant untereinander', () => {
    expect(zonenLage('seite_fuss', 'quer')).toEqual([
      { links: 0, oben: 0, breite: 0.68, hoehe: 0.88 },
      { links: 0.68, oben: 0, breite: 0.32, hoehe: 0.88 },
      { links: 0, oben: 0.88, breite: 1, hoehe: 0.12 },
    ]);
    expect(zonenLage('halb', 'hoch').map((z) => z.oben)).toEqual([0, 0.5]);
  });
});

describe('zonenAusrichtung', () => {
  it('nimmt die Fassung, die zur Form der Zone passt', () => {
    expect(zonenAusrichtung('vollbild', 'quer', 0)).toBe('quer');
    expect(zonenAusrichtung('vollbild', 'hoch', 0)).toBe('hoch');
    // half of a landscape screen is upright
    expect(zonenAusrichtung('halb', 'quer', 0)).toBe('hoch');
    expect(zonenAusrichtung('halb', 'hoch', 1)).toBe('quer');
    expect(zonenAusrichtung('seite', 'quer', 0)).toBe('quer');
    expect(zonenAusrichtung('seite', 'quer', 1)).toBe('hoch');
    expect(zonenAusrichtung('seite_fuss', 'quer', 2)).toBe('quer');
  });
});

describe('seiteFolieSchema', () => {
  it('nimmt passende Zonen an', () => {
    expect(seiteFolieSchema.safeParse(folie('vollbild', [text])).success).toBe(true);
    expect(seiteFolieSchema.safeParse(folie('fuss', [text, fuss])).success).toBe(true);
    expect(
      seiteFolieSchema.safeParse(
        folie('seite_fuss', [
          { art: 'medium', medium: 'bild', datei: SHA },
          { art: 'baustein', baustein: 'woche', woche: 'diese' },
          fuss,
        ]),
      ).success,
    ).toBe(true);
    expect(
      seiteFolieSchema.safeParse(
        folie('halb', [
          { art: 'baustein', baustein: 'premiere', produktion: null, beginn: null },
          {
            art: 'baustein',
            baustein: 'heute',
            spielstaette: null,
            leer: 'ueberspringen',
          },
        ]),
      ).success,
    ).toBe(true);
  });

  it('lehnt falsche Zahl, Fußleiste am falschen Platz und Unbekanntes ab', () => {
    expect(seiteFolieSchema.safeParse(folie('halb', [text])).success).toBe(false);
    expect(seiteFolieSchema.safeParse(folie('fuss', [text, text])).success).toBe(false);
    expect(seiteFolieSchema.safeParse(folie('vollbild', [fuss])).success).toBe(false);
    expect(seiteFolieSchema.safeParse(folie('raster', [text])).success).toBe(false);
    expect(seiteFolieSchema.safeParse(folie('vollbild', [{ ...text, mehr: 1 }])).success).toBe(
      false,
    );
    expect(
      seiteFolieSchema.safeParse(folie('vollbild', [{ art: 'baustein', baustein: 'monat' }]))
        .success,
    ).toBe(false);
  });
});
