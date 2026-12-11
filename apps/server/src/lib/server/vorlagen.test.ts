import { describe, expect, it } from 'vitest';
import { z } from 'zod';
import { ausFormular, formularWerte } from './vorlagen.ts';

const formular = (werte: Record<string, string>) => {
  const f = new FormData();
  for (const [k, v] of Object.entries(werte)) f.set(k, v);
  return f;
};
const PROD = '00000000-0000-4000-8000-000000000401';

describe('ausFormular', () => {
  it('liest die Fokus-Einstellungen; leere eigene Texte bedeuten „aus dem Spielplan“', () => {
    expect(
      ausFormular(
        'fokus',
        formular({
          produktion: PROD,
          termine: '2',
          bild: 'ja',
          besetzung: 'ja',
          leer: 'zeigen',
          titel: '  Mein   Titel ',
          untertitel: '',
        }),
      ),
    ).toEqual({
      vorlage: 'fokus',
      produktion: PROD,
      termine: 2,
      bild: true,
      besetzung: true,
      leer: 'zeigen',
      titel: 'Mein Titel',
      untertitel: null,
    });
    // checkbox not sent = no image
    expect(
      ausFormular('fokus', formular({ produktion: PROD, termine: '0', leer: 'ueberspringen' })),
    ).toMatchObject({ bild: false, besetzung: false });
    expect(
      ausFormular('fokus', formular({ produktion: PROD, termine: '60', leer: 'ueberspringen' })),
    ).toMatchObject({ termine: 60 });
  });

  it('meldet fehlende oder falsche Werte mit verständlichem Text', () => {
    const fehler = (w: Record<string, string>) => {
      try {
        ausFormular('fokus', formular(w));
      } catch (e) {
        return (e as z.ZodError).issues[0]?.message;
      }
      return null;
    };
    expect(fehler({ produktion: '', termine: '3', leer: 'zeigen' })).toBe('Wähle eine Produktion.');
    expect(fehler({ produktion: PROD, termine: '6', leer: 'zeigen' })).toBe(
      'Wähle 0 bis 5 Termine oder „alle“.',
    );
    expect(
      fehler({ produktion: PROD, termine: '3', leer: 'zeigen', titel: 'x'.repeat(121) }),
    ).toMatch(/höchstens 120 Zeichen/);
  });

  it('liest die automatische Auswahl (Listen ohne Leere und Doppelte)', () => {
    const f = formular({ anzahl: '8', tage: '14', termine: '60', bild: 'ja' });
    for (const o of ['Spielstätte A', ' Spielstätte A ', '']) f.append('spielstaetten', o);
    f.append('sparten', 'Sparte A');
    f.append('ausschliessen', PROD);
    expect(ausFormular('auswahl', f)).toEqual({
      vorlage: 'auswahl',
      spielstaetten: ['Spielstätte A'],
      sparten: ['Sparte A'],
      anzahl: 8,
      tage: 14,
      ausschliessen: [PROD],
      termine: 60,
      bild: true,
      besetzung: false,
    });
    const fehler = (w: Record<string, string>) => {
      try {
        ausFormular('auswahl', formular({ anzahl: '5', tage: '30', termine: '60', ...w }));
      } catch (e) {
        return (e as z.ZodError).issues[0]?.message;
      }
      return null;
    };
    expect(fehler({})).toBeNull();
    expect(fehler({ anzahl: '0' })).toBe('Wähle mindestens 1 Produktion.');
    expect(fehler({ anzahl: '21' })).toBe('Höchstens 20 Produktionen.');
    expect(fehler({ tage: '60' })).toBe('Wähle einen Zeitraum.');
    expect(fehler({ ausschliessen: 'kaputt' })).toBe('Unbekannte Produktion.');
  });

  it('liest die Heute-Einstellungen', () => {
    expect(ausFormular('heute', formular({ spielstaette: '', leer: 'hinweis' }))).toEqual({
      vorlage: 'heute',
      spielstaette: null,
      leer: 'hinweis',
    });
    expect(() => ausFormular('heute', formular({ leer: 'irgendwas' }))).toThrow();
  });
});

describe('Monatsspielplan', () => {
  it('liest nur „ohne Vorstellungen“; Vorgabe Hinweis', () => {
    const f = new FormData();
    f.set('leer', 'ueberspringen');
    expect(ausFormular('monat', f)).toEqual({ vorlage: 'monat', leer: 'ueberspringen' });
    expect(() => ausFormular('monat', new FormData())).toThrow();
    expect(formularWerte('monat').leer).toBe('hinweis');
  });
});

describe('formularWerte', () => {
  it('füllt Vorgaben für eine neue Folie', () => {
    expect(formularWerte('fokus')).toMatchObject({
      termine: 60,
      bild: true,
      besetzung: true,
      leer: 'ueberspringen',
    });
    expect(formularWerte('heute')).toMatchObject({ leer: 'hinweis', spielstaette: '' });
    expect(formularWerte('auswahl')).toMatchObject({ anzahl: 10, tage: 30, spielstaetten: [] });
    expect(
      formularWerte('auswahl', { anzahl: 3, tage: 7, sparten: ['Sparte A', 5] }),
    ).toMatchObject({ anzahl: 3, tage: 7, sparten: ['Sparte A'] });
    expect(
      formularWerte('fokus', { produktion: PROD, bild: false, leer: 'zeigen', termine: 0 }),
    ).toMatchObject({
      produktion: PROD,
      bild: false,
      leer: 'zeigen',
      termine: 0,
    });
  });
});
