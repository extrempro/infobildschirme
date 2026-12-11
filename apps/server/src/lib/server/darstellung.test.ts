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
      schriften: { titel: null, text: null },
    });
  });
});
