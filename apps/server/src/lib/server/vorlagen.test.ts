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

  it('liest die Heute-Einstellungen', () => {
    expect(ausFormular('heute', formular({ spielstaette: '', leer: 'hinweis' }))).toEqual({
      vorlage: 'heute',
      spielstaette: null,
      leer: 'hinweis',
    });
    expect(() => ausFormular('heute', formular({ leer: 'irgendwas' }))).toThrow();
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
