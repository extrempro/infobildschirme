import { describe, expect, it } from 'vitest';
import { ausschnitt, BILDSCHIRM, hochFilter } from './umrechnen.ts';

describe('ausschnitt (Fokuspunkt)', () => {
  const quelle = { breite: 3000, hoehe: 2000 };

  it('füllt das Querformat und zentriert ohne Fokus-Verschiebung', () => {
    expect(ausschnitt(quelle, BILDSCHIRM.quer, { x: 0.5, y: 0.5 })).toEqual({
      breite: 1920,
      hoehe: 1280,
      links: 0,
      oben: 100,
    });
  });

  it('verschiebt das Hochformat zum Fokuspunkt und bleibt im Bild', () => {
    expect(ausschnitt(quelle, BILDSCHIRM.hoch, { x: 0.5, y: 0.5 })).toMatchObject({
      breite: 2880,
      hoehe: 1920,
      links: 900,
    });
    expect(ausschnitt(quelle, BILDSCHIRM.hoch, { x: 0, y: 0.5 }).links).toBe(0);
    expect(ausschnitt(quelle, BILDSCHIRM.hoch, { x: 1, y: 0.5 }).links).toBe(2880 - 1080);
  });

  it('vergrößert kleine Bilder auf Bildschirmgröße', () => {
    const a = ausschnitt({ breite: 800, hoehe: 600 }, BILDSCHIRM.quer, { x: 0.5, y: 0.5 });
    expect(a.breite).toBe(1920);
    expect(a.hoehe).toBe(1440);
    expect(a.oben).toBe(180);
  });
});

describe('hochFilter (Hochformat-Ausschnitt aus einem Video)', () => {
  it('skaliert auf volle Höhe und schneidet um den Fokuspunkt', () => {
    expect(hochFilter({ breite: 1920, hoehe: 1080 }, { x: 0.5, y: 0.5 })).toBe(
      'scale=3412:1920,crop=1080:1920:1167:0',
    );
    expect(hochFilter({ breite: 1920, hoehe: 1080 }, { x: 0, y: 0.5 })).toBe(
      'scale=3412:1920,crop=1080:1920:0:0',
    );
  });
  it('bleibt am Rand im Bild, auch nach dem Abrunden auf gerade Größen', () => {
    for (const x of [0.9, 0.99, 1]) {
      const m = /scale=(\d+):(\d+),crop=1080:1920:(\d+):(\d+)/.exec(
        hochFilter({ breite: 3840, hoehe: 2160 }, { x, y: 0.5 }),
      )!;
      expect(Number(m[3]) + 1080).toBeLessThanOrEqual(Number(m[1]));
      expect(Number(m[4]) + 1920).toBeLessThanOrEqual(Number(m[2]));
    }
  });
});
