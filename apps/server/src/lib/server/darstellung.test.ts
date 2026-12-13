import { describe, expect, it } from 'vitest';
import {
  DarstellungFehler,
  farbenAus,
  fussAus,
  qrAus,
  istWoff2,
  kontrastZuWeiss,
  kopfAus,
  lesen,
  LEER,
  logoErkennen,
  wichtigAus,
} from './darstellung.ts';

const formular = (w: Record<string, string>) => {
  const f = new FormData();
  for (const [k, v] of Object.entries(w)) f.set(k, v);
  return f;
};

describe('Darstellung', () => {
  it('Farben: je Zeile oder mit Komma, ohne #, doppelte einmal; zu helle abgelehnt', () => {
    expect(farbenAus('#123456\n2F5BD3, #123456')).toEqual(['#123456', '#2f5bd3']);
    expect(farbenAus('  ')).toEqual([]);
    expect(() => farbenAus('#fff')).toThrow(/keine Farbe/);
    expect(() => farbenAus('#ffd700')).toThrow(/zu schwach.*nötig 4,5 : 1/);
    expect(() =>
      farbenAus(
        Array(9)
          .fill('#000000')
          .map((_, i) => `#00000${i}`)
          .join(' '),
      ),
    ).toThrow(DarstellungFehler);
    expect(kontrastZuWeiss('#000000')).toBeCloseTo(21, 0);
    expect(kontrastZuWeiss('#ffffff')).toBeCloseTo(1, 5);
  });

  it('Kopf: leere Zeilen fallen weg, halbe Zeilen und doppelte Sparten nicht', () => {
    expect(
      kopfAus(
        formular({
          sparte_0: '',
          links_0: ' Haus ',
          rechts_0: 'A | B',
          sparte_1: 'Sparte A',
          links_1: '',
          rechts_1: '',
          sparte_2: 'Sparte B',
          links_2: 'Haus',
          rechts_2: 'Sparte B',
        }),
      ),
    ).toEqual([
      { sparte: null, links: 'Haus', rechts: 'A | B' },
      { sparte: 'Sparte B', links: 'Haus', rechts: 'Sparte B' },
    ]);
    expect(() => kopfAus(formular({ links_0: 'Haus' }))).toThrow(/Zeile 1/);
    expect(() =>
      kopfAus(
        formular({
          sparte_0: 'A',
          links_0: 'x',
          rechts_0: 'y',
          sparte_1: 'a',
          links_1: 'x',
          rechts_1: 'y',
        }),
      ),
    ).toThrow(/nur einmal/);
    expect(fussAus(formular({ fuss: ' www.example.com ' }))).toBe('www.example.com');
    expect(fussAus(formular({}))).toBeNull();
    expect(qrAus(formular({ qr: 'ja' }), 'www.example.com')).toBe(true);
    expect(qrAus(formular({}), 'www.example.com')).toBe(false);
    expect(() => qrAus(formular({ qr: 'ja' }), null)).toThrow(/Web-Adresse/);
  });

  it('WOFF2 am Inhalt erkannt; Gespeichertes robust gelesen', () => {
    expect(istWoff2(Buffer.concat([Buffer.from('wOF2'), Buffer.alloc(60)]))).toBe(true);
    expect(istWoff2(Buffer.concat([Buffer.from('wOFF'), Buffer.alloc(60)]))).toBe(false);
    expect(istWoff2(Buffer.from('wOF2'))).toBe(false);
    expect(lesen(null)).toEqual(LEER);
    expect(lesen({ farben: ['nein'], fuss: 'x', schriften: { titel: 'kaputt' } })).toEqual({
      farben: [],
      kopf: [],
      fuss: 'x',
      qr: false,
      wichtig: null,
      schriften: { titel: null, text: null },
      logo: null,
    });
    const sha = 'a'.repeat(64);
    expect(
      lesen({ logo: { original: sha, mime: 'image/svg+xml', datei: null, fehler: null } }).logo,
    ).toEqual({ original: sha, mime: 'image/svg+xml', datei: null, fehler: null });
    expect(lesen({ logo: { original: 'x', mime: 'image/gif' } }).logo).toBeNull();
  });
});

describe('wichtigAus (0.89.0)', () => {
  it('nimmt eine Farbe mit genug Kontrast zu weißer Schrift; leer und Vorgabe = keine eigene', () => {
    expect(wichtigAus('')).toBeNull();
    expect(wichtigAus('#B4530B')).toBeNull();
    expect(wichtigAus('7a2e0e')).toBe('#7a2e0e');
    expect(() => wichtigAus('#f5a623')).toThrow(/Weiße Schrift auf #f5a623 ist zu schwach/);
    expect(() => wichtigAus('orange')).toThrow(/keine Farbe/);
  });
});

describe('logoErkennen', () => {
  const png = Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    Buffer.alloc(20),
  ]);
  const webp = Buffer.concat([Buffer.from('RIFF\0\0\0\0WEBPVP8L'), Buffer.alloc(20)]);
  it('erkennt PNG und WebP am Inhalt', () => {
    expect(logoErkennen(png)).toBe('image/png');
    expect(logoErkennen(webp)).toBe('image/webp');
    expect(logoErkennen(Buffer.from([0xff, 0xd8, 0xff, 0xe0, ...Array(20).fill(0)]))).toBeNull();
  });
  it('erkennt SVG mit XML-Kopf, Kommentar und BOM', () => {
    const svg = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 10 10"/>';
    expect(logoErkennen(Buffer.from(svg))).toBe('image/svg+xml');
    expect(logoErkennen(Buffer.from(`\uFEFF<?xml version="1.0"?>\n<!-- x -->\n${svg}`))).toBe(
      'image/svg+xml',
    );
  });
  it('lehnt SVG mit DOCTYPE oder Entitäten und anderen Text ab', () => {
    expect(
      logoErkennen(
        Buffer.from('<?xml version="1.0"?><!DOCTYPE svg [<!ENTITY a "x">]><svg>&a;</svg>'),
      ),
    ).toBeNull();
    expect(logoErkennen(Buffer.from('<html><svg></svg></html>'))).toBeNull();
    expect(logoErkennen(Buffer.from('kurz'))).toBeNull();
    expect(logoErkennen(Buffer.from('<!-- offen <svg></svg>'))).toBeNull();
    // many comments are handled quickly (no catastrophic backtracking)
    const start = Date.now();
    expect(logoErkennen(Buffer.from(`<!--${'--><!--'.repeat(50_000)}x`))).toBeNull();
    expect(Date.now() - start).toBeLessThan(1000);
  });
});
