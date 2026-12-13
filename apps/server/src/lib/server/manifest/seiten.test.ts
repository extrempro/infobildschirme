import { describe, expect, it } from 'vitest';
import { naechstePremiere, seiteFolie, seitenProduktionen, type SeitenBestand } from './seiten.ts';

const ID = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`;
const premiere = (n: number, beginn: string, sparte: string | null) => ({
  produktion: ID(n),
  beginn,
  sparte,
});

describe('naechstePremiere', () => {
  const liste = [
    premiere(1, '2027-02-01T19:00:00+01:00', 'Sparte A'),
    premiere(2, '2027-03-01T19:00:00+01:00', 'Sparte B'),
    premiere(3, '2027-05-01T19:00:00+02:00', 'Sparte A'),
  ];
  it('nimmt die erste Premiere, wahlweise einer Sparte', () => {
    expect(naechstePremiere(liste, null)?.produktion).toBe(ID(1));
    expect(naechstePremiere(liste, ' sparte b ')?.produktion).toBe(ID(2));
    expect(naechstePremiere(liste, 'Sparte Z')).toBeNull();
    expect(naechstePremiere([], null)).toBeNull();
  });
});

describe('seiteFolie', () => {
  const bestand = (zonen: unknown[], raster = 'vollbild' as const): SeitenBestand => ({
    seiten: [{ playlist_id: ID(30), position: 0, id: ID(60), raster, zonen, dauer_ms: 10_000 }],
    medien: [
      {
        medium_id: ID(70),
        art: 'video',
        variante: 'quer',
        sha256: 'a'.repeat(64),
        mime: 'video/mp4',
        groesse: '5',
        dauer_ms: 31_000,
      },
    ],
    premieren: [premiere(5, '2027-04-01T19:00:00+02:00', null)],
  });
  const kann = { seiten: true, vorlagen: true };
  const b = { ausrichtung: 'quer' as const };

  it('nimmt bei einem Video dessen Länge', () => {
    const s = bestand([{ art: 'medium', medium: ID(70) }]);
    const dateien = new Map();
    expect(seiteFolie(s.seiten[0]!, s, b, dateien, kann)).toMatchObject({ dauer_ms: 31_000 });
    expect([...dateien.keys()]).toEqual(['a'.repeat(64)]);
  });

  it('setzt die nächste Premiere ein und lässt Premieren in seitenProduktionen', () => {
    const s = bestand([{ art: 'baustein', baustein: 'premiere', sparte: null }]);
    expect(seiteFolie(s.seiten[0]!, s, b, new Map(), kann)).toMatchObject({
      zonen: [{ baustein: 'premiere', produktion: ID(5), beginn: '2027-04-01T19:00:00+02:00' }],
    });
    expect(seiteFolie(s.seiten[0]!, { ...s, premieren: [] }, b, new Map(), kann)).toMatchObject({
      zonen: [{ baustein: 'premiere', produktion: null, beginn: null }],
    });
    expect(seitenProduktionen(s)).toEqual([ID(5)]);
  });

  it('Ausrichtung nur für Player ab 0.86.0; Vorstellung fehlt neben „Heute“ und „Woche“', () => {
    const s = bestand(
      [
        {
          art: 'text',
          oberzeile: null,
          titel: 'T',
          text: null,
          hinweis: null,
          ausrichtung: 'rechts',
          senkrecht: 'oben',
        },
        {
          art: 'fuss',
          vorstellung: true,
          uhr: true,
          adresse: false,
          logo: false,
          verteilung: 'mitte',
        },
      ],
      'fuss' as 'vollbild',
    );
    const neu = seiteFolie(s.seiten[0]!, s, b, new Map(), { ...kann, ausrichtung: true });
    expect(neu).toMatchObject({
      zonen: [
        { art: 'text', ausrichtung: 'rechts', senkrecht: 'oben' },
        { art: 'fuss', vorstellung: true, verteilung: 'mitte' },
      ],
    });
    const alt = seiteFolie(s.seiten[0]!, s, b, new Map(), kann) as { zonen: object[] };
    expect(alt.zonen[0]).not.toHaveProperty('ausrichtung');
    expect(alt.zonen[1]).not.toHaveProperty('verteilung');

    for (const baustein of [
      { art: 'baustein', baustein: 'heute', spielstaette: null, leer: 'hinweis' },
      { art: 'baustein', baustein: 'woche', woche: 'diese' },
    ]) {
      const h = bestand(
        [baustein, { art: 'fuss', vorstellung: true, uhr: true, adresse: false, logo: false }],
        'fuss' as 'vollbild',
      );
      expect(seiteFolie(h.seiten[0]!, h, b, new Map(), kann)).toMatchObject({
        zonen: [{}, { art: 'fuss', vorstellung: false, uhr: true }],
      });
    }
  });

  it('ältere Player ohne Vorlagen bekommen keine Seite', () => {
    const s = bestand([
      { art: 'baustein', baustein: 'heute', spielstaette: null, leer: 'hinweis' },
    ]);
    expect(
      seiteFolie(s.seiten[0]!, s, b, new Map(), { seiten: false, vorlagen: false }),
    ).toBeNull();
    expect(seiteFolie(s.seiten[0]!, s, b, new Map(), { seiten: false, vorlagen: true })).toEqual({
      id: ID(60),
      art: 'vorlage',
      vorlage: 'heute',
      dauer_ms: 10_000,
      spielstaette: null,
      leer: 'hinweis',
    });
  });
});
