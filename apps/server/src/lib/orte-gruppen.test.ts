import { describe, expect, it } from 'vitest';
import { auswahlKurz, EINZELNE, orteFiltern, orteGruppieren } from './orte-gruppen.ts';

const orte = [
  'Haus A, Studio',
  'Haus A, Großer Saal',
  'Konzerthaus B, Kleiner Saal',
  'Konzerthaus B, Großer Saal',
  'Halle C, Saal',
  'Spielort D',
  'Haus A, Foyer',
];

describe('Spielstätten nach Haus', () => {
  it('gruppiert ab zwei Räumen, Einzelne zuletzt', () => {
    const g = orteGruppieren(orte);
    expect(g.map((x) => x.name)).toEqual(['Haus A', 'Konzerthaus B', EINZELNE]);
    expect(g[0]!.orte.map((o) => o.name)).toEqual(['Foyer', 'Großer Saal', 'Studio']);
    expect(g[2]!.orte.map((o) => o.wert)).toEqual(['Halle C, Saal', 'Spielort D']);
  });

  it('ohne Häuser bleibt die Liste flach', () => {
    expect(orteGruppieren(['Spielstätte B', 'Spielstätte A', 'Spielstätte A'])).toEqual([
      {
        name: null,
        orte: [
          { wert: 'Spielstätte A', name: 'Spielstätte A' },
          { wert: 'Spielstätte B', name: 'Spielstätte B' },
        ],
      },
    ]);
    expect(orteGruppieren([])).toEqual([]);
  });

  it('sucht in Haus und Raum', () => {
    const g = orteGruppieren(orte);
    expect(orteFiltern(g, 'konzert').map((x) => x.orte.length)).toEqual([2]);
    expect(orteFiltern(g, 'GROSSER').length).toBe(0);
    expect(orteFiltern(g, 'großer saal').map((x) => x.name)).toEqual(['Haus A', 'Konzerthaus B']);
    expect(orteFiltern(g, '  ')).toBe(g);
  });

  it('fasst ein ganzes Haus zusammen und behält Unbekanntes', () => {
    const g = orteGruppieren(orte);
    expect(
      auswahlKurz(g, [
        'Konzerthaus B, Großer Saal',
        'Konzerthaus B, Kleiner Saal',
        'Haus A, Studio',
        'Spielort D',
        'Alt',
      ]),
    ).toEqual(['Haus A, Studio', 'Konzerthaus B – alle 2', 'Spielort D', 'Alt']);
  });
});
