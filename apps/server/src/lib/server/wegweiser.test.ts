import { describe, expect, it } from 'vitest';
import {
  regelnFuer,
  wegweiserAbschaltung,
  wegweiserFuer,
  type WegweiserBestand,
} from './manifest/wegweiser.ts';
import {
  abschaltText,
  aufbauAusFormular,
  aufbauSchema,
  regelSchema,
  regelText,
  symbolZustand,
  wegweiserKuerzel,
  type RegelZeile,
} from './wegweiser.ts';

const zeit = (tage: number[], von = '18:00', bis = '23:00'): RegelZeile => ({
  id: 'r',
  art: 'zeit',
  tage,
  von,
  bis,
  spielstaette: null,
  vorlauf_min: null,
  nachlauf_min: null,
});
const vorstellung = (ort: string | null, vor = 60, nach = 0): RegelZeile => ({
  id: 'v',
  art: 'vorstellung',
  tage: null,
  von: null,
  bis: null,
  spielstaette: ort,
  vorlauf_min: vor,
  nachlauf_min: nach,
});

describe('Wegweiser (Server)', () => {
  it('Texte und Kürzel', () => {
    expect(wegweiserKuerzel(3)).toBe('W-03');
    expect(regelText(zeit([1, 2, 3, 4, 5, 6, 7]))).toBe('täglich 18:00–23:00');
    expect(regelText(zeit([1, 2, 3, 4, 5]))).toBe('Mo–Fr 18:00–23:00');
    expect(regelText(zeit([6, 3]))).toBe('Mi, Sa 18:00–23:00');
    expect(regelText(vorstellung('Saal A', 90, 15))).toBe(
      'bei Vorstellungen (Saal A), 90 Min. vorher bis Ende, 15 Min. danach',
    );
    expect(regelText(vorstellung(null))).toBe('bei Vorstellungen, 60 Min. vorher bis Ende');
  });

  it('Zustand: Hand vor Zeitplan, ohne Zeitplan an', () => {
    expect(symbolZustand({ hand: true, regeln: [zeit([1])] })).toBe('an');
    expect(symbolZustand({ hand: false, regeln: [] })).toBe('aus');
    expect(symbolZustand({ hand: null, regeln: [zeit([1])] })).toBe('plan');
    expect(symbolZustand({ hand: null, regeln: [] })).toBe('an');
  });

  it('Formular des Aufbaus und Prüfung', () => {
    const f = new FormData();
    f.set('name', 'Foyer');
    f.set('kopf_links', ' ');
    f.set('ebenen', '2');
    f.set('e0_id', '');
    f.set('e0_titel', 'Eingang');
    f.append('e0_links', 'garderobe');
    f.append('e0_rechts', 'wc');
    f.append('e0_rechts', 'aufzug');
    f.set('e1_titel', '');
    const g = aufbauSchema.safeParse(aufbauAusFormular(f));
    expect(g.success).toBe(false);
    expect(g.error?.issues[0]?.path).toEqual(['ebenen', 1, 'titel']);
    f.set('e1_titel', '1. Rang');
    const ok = aufbauSchema.parse(aufbauAusFormular(f));
    expect(ok.kopf_links).toBeNull();
    expect(ok.ebenen[0]!.symbole).toEqual({
      links: ['garderobe'],
      mitte: [],
      rechts: ['wc', 'aufzug'],
    });
    f.append('e1_mitte', 'kaffee');
    expect(aufbauSchema.safeParse(aufbauAusFormular(f)).success).toBe(false);
  });

  it('Regeln prüfen', () => {
    expect(
      regelSchema.safeParse({ art: 'zeit', tage: [1], von: '18:00', bis: '24:00' }).success,
    ).toBe(true);
    expect(
      regelSchema.safeParse({ art: 'zeit', tage: [], von: '18:00', bis: '20:00' }).success,
    ).toBe(false);
    expect(
      regelSchema.safeParse({ art: 'zeit', tage: [1], von: '25:00', bis: '20:00' }).success,
    ).toBe(false);
    const v = regelSchema.parse({
      art: 'vorstellung',
      spielstaette: ' ',
      vorlauf_min: '30',
      nachlauf_min: '0',
    });
    expect(v).toEqual({ art: 'vorstellung', spielstaette: null, vorlauf_min: 30, nachlauf_min: 0 });
  });

  it('Vorstellungen werden zu Zeitfenstern, vergangene fallen weg', () => {
    const jetzt = new Date('2027-01-13T12:00:00Z');
    const termine = [
      {
        beginn: '2027-01-13T18:30:00.000Z',
        ende: '2027-01-13T21:00:00.000Z',
        spielstaette: 'Saal A',
      },
      {
        beginn: '2027-01-14T18:30:00.000Z',
        ende: '2027-01-14T21:00:00.000Z',
        spielstaette: 'Saal B',
      },
      {
        beginn: '2027-01-12T18:30:00.000Z',
        ende: '2027-01-12T21:00:00.000Z',
        spielstaette: 'Saal A',
      },
    ];
    expect(regelnFuer([vorstellung('saal a', 60, 30), zeit([1])], termine, jetzt)).toEqual([
      { art: 'zeit', tage: [1], von: '18:00', bis: '23:00' },
      { art: 'fenster', von: '2027-01-13T17:30:00.000Z', bis: '2027-01-13T21:30:00.000Z' },
    ]);
    expect(regelnFuer([vorstellung(null)], termine, jetzt)).toHaveLength(2);
  });

  it('Abweichungen gelten nur für ihren Bildschirm', () => {
    const bestand: WegweiserBestand = {
      wegweiser: [
        {
          id: 'w',
          kopf_links: null,
          kopf_rechts: null,
          abschalt_modus: 'gruppe',
          abschalt_von: null,
          abschalt_bis: null,
          abschalt_wochenende: false,
          abschalt_verlaengern: false,
          abschalt_spielstaetten: [],
          ebenen: [
            {
              id: 'e',
              titel: 'Eingang',
              titel_en: null,
              symbole: [
                { id: 's1', art: 'wc', seite: 'links', hand: null, regeln: [] },
                { id: 's2', art: 'bar', seite: 'rechts', hand: false, regeln: [zeit([1])] },
                { id: 's3', art: 'information', seite: 'mitte', hand: null, regeln: [zeit([1])] },
              ],
            },
          ],
        },
      ],
      abweichungen: [
        { bildschirm_id: 'b1', symbol_id: 's1', an: false },
        { bildschirm_id: 'b1', symbol_id: 's2', an: true },
      ],
      termine: [],
    };
    const zustaende = (b: string) =>
      wegweiserFuer('w', b, bestand)!.ebenen[0]!.symbole.map((s) => [s.zustand, s.regeln.length]);
    expect(zustaende('b1')).toEqual([
      ['aus', 0],
      ['an', 0],
      ['plan', 1],
    ]);
    expect(zustaende('b2')).toEqual([
      ['an', 0],
      ['aus', 0],
      ['plan', 1],
    ]);
    expect(wegweiserFuer('fehlt', 'b1', bestand)).toBeNull();
    // shutdown time: like the group, none, own
    expect(wegweiserAbschaltung('w', bestand)).toBeNull();
    bestand.wegweiser[0]!.abschalt_modus = 'keine';
    expect(wegweiserAbschaltung('w', bestand)).toBe('keine');
    Object.assign(bestand.wegweiser[0]!, {
      abschalt_modus: 'eigen',
      abschalt_von: '23:30',
      abschalt_bis: '06:00',
      abschalt_verlaengern: true,
      abschalt_spielstaetten: ['Spielstätte A'],
    });
    expect(wegweiserAbschaltung('w', bestand)).toEqual({
      von: '23:30',
      bis: '06:00',
      wochenende: false,
      verlaengern: true,
      spielstaetten: ['Spielstätte A'],
    });
    expect(
      abschaltText({ aus_ab: '23:30', an_um: '06:00', wochenende: true, verlaengern: true }),
    ).toBe('aus 23:30–06:00, am Wochenende aus, bei Vorstellungen an');
    expect(
      abschaltText({
        aus_ab: '23:30',
        an_um: '06:00',
        wochenende: false,
        verlaengern: true,
        spielstaetten: ['Spielstätte A', 'Spielstätte B'],
      }),
    ).toBe('aus 23:30–06:00, bei Vorstellungen an (Spielstätte A, Spielstätte B)');
  });
});
