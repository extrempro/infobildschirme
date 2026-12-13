import { describe, expect, it } from 'vitest';
import {
  fussleisteAusFormular,
  fussleistenKuerzel,
  plaetzeLesen,
  plaetzePruefen,
  plaetzeText,
} from './fussleisten.ts';

describe('Fußleisten', () => {
  it('Kürzel und Text der Plätze', () => {
    expect(fussleistenKuerzel(3)).toBe('F-03');
    expect(plaetzeText(['logo', 'leer', 'uhr'])).toBe('Logo · Uhr und Datum');
    expect(plaetzeText(['leer', 'leer', 'leer'])).toBe('Leer');
  });

  it('liest gespeicherte Plätze, Kaputtes als Vorgabe', () => {
    expect(plaetzeLesen(['adresse', 'leer', 'vorstellung'])).toEqual([
      'adresse',
      'leer',
      'vorstellung',
    ]);
    expect(plaetzeLesen(['logo', 'uhr'])).toEqual(['logo', 'vorstellung', 'uhr']);
    expect(plaetzeLesen(null)).toEqual(['logo', 'vorstellung', 'uhr']);
    expect(plaetzeLesen(['logo', 'ticker', 'uhr'])).toEqual(['logo', 'vorstellung', 'uhr']);
  });

  it('prüft die Plätze: bekannt, jeder Inhalt einmal, mindestens einer gefüllt', () => {
    expect(plaetzePruefen(['logo', 'leer', 'leer'])).toEqual({
      ok: true,
      plaetze: ['logo', 'leer', 'leer'],
    });
    expect(plaetzePruefen(['logo', 'ticker', 'uhr'])).toMatchObject({ ok: false, platz: 1 });
    expect(plaetzePruefen(['uhr', 'logo', 'uhr'])).toEqual({
      ok: false,
      platz: 2,
      fehler: '„Uhr und Datum“ steht schon links. Jeder Inhalt nur einmal.',
    });
    expect(plaetzePruefen(['leer', 'leer', 'leer'])).toEqual({
      ok: false,
      platz: 0,
      fehler: 'Fülle mindestens einen Platz.',
    });
  });

  it('liest das Formular und nennt das Feld mit dem Fehler', () => {
    const form = (name: string, ...plaetze: string[]) => {
      const f = new FormData();
      f.set('name', name);
      f.set('bereich', 'b');
      plaetze.forEach((p, i) => f.set(`platz${i}`, p));
      return f;
    };
    expect(fussleisteAusFormular(form(' Foyer ', 'logo', 'vorstellung', 'uhr'))).toEqual({
      ok: true,
      name: 'Foyer',
      plaetze: ['logo', 'vorstellung', 'uhr'],
      bereich: 'b',
    });
    expect(fussleisteAusFormular(form('', 'logo', 'leer', 'leer'))).toMatchObject({
      ok: false,
      feld: 'name',
    });
    expect(fussleisteAusFormular(form('x'.repeat(81), 'logo', 'leer', 'leer'))).toMatchObject({
      ok: false,
      feld: 'name',
    });
    expect(fussleisteAusFormular(form('Foyer', 'logo', 'logo', 'leer'))).toMatchObject({
      ok: false,
      feld: 'platz1',
      werte: { name: 'Foyer', plaetze: ['logo', 'logo', 'leer'] },
    });
  });
});
