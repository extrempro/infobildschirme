import { describe, expect, it } from 'vitest';
import {
  formateVon,
  fussleisteAusFormular,
  fussleisteWerte,
  inhaltText,
  texteLesen,
  wichtigBis,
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
      aufteilung: 'plaetze',
      texte: [],
      takt_s: 10,
      lauftext: false,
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

  describe('Texte (0.89.0)', () => {
    const heute = '2027-01-13';
    const form = (felder: Record<string, string>) => {
      const f = new FormData();
      const alles: Record<string, string> = {
        name: 'Foyer',
        bereich: 'b',
        aufteilung: 'plaetze',
        platz0: 'logo',
        platz1: 'text',
        platz2: 'uhr',
        takt_s: '10',
        ...felder,
      };
      for (const [k, v] of Object.entries(alles)) f.set(k, v);
      return f;
    };
    const lesen = (felder: Record<string, string>, formate: ('quer' | 'hoch')[] = ['quer']) =>
      fussleisteAusFormular(form(felder), { formate, heute });

    it('liest Texte, lässt leere Zeilen aus', () => {
      expect(
        lesen({
          text0: ' Garderobe oben ',
          symbol0: 'garderobe',
          text2: 'Einlass Seiteneingang',
          wichtig2: 'on',
          bis2: '2027-01-20',
          takt_s: '15',
          lauftext: 'on',
        }),
      ).toMatchObject({
        ok: true,
        texte: [
          { text: 'Garderobe oben', symbol: 'garderobe', wichtig: false, bis: null },
          { text: 'Einlass Seiteneingang', symbol: null, wichtig: true, bis: '2027-01-20' },
        ],
        takt_s: 15,
        lauftext: true,
      });
    });

    it('Fehler stehen am Feld', () => {
      expect(lesen({})).toMatchObject({ ok: false, feld: 'text0' });
      expect(lesen({ text0: 'A', wichtig0: 'on' })).toMatchObject({ ok: false, feld: 'bis0' });
      expect(lesen({ text0: 'A', bis0: '2027-01-12' })).toMatchObject({
        ok: false,
        feld: 'bis0',
        fehler: 'Das Datum liegt in der Vergangenheit.',
      });
      expect(
        lesen({ text0: 'A', wichtig0: 'on', bis0: heute, text1: 'B', wichtig1: 'on', bis1: heute }),
      ).toMatchObject({ ok: false, feld: 'text1', fehler: 'Nur ein Text kann wichtig sein.' });
      expect(lesen({ text0: 'A', symbol0: 'rakete' })).toMatchObject({
        ok: false,
        feld: 'symbol0',
      });
      expect(lesen({ text1: '', wichtig1: 'on' })).toMatchObject({ ok: false, feld: 'text1' });
      expect(lesen({ takt_s: '5', text0: 'A' })).toMatchObject({ ok: false, feld: 'takt_s' });
      // a normal text without a place would never show
      expect(lesen({ platz1: 'vorstellung', text0: 'A' })).toMatchObject({
        ok: false,
        feld: 'text0',
      });
      // an important one always takes the whole strip
      expect(
        lesen({ platz1: 'vorstellung', text0: 'A', wichtig0: 'on', bis0: heute }),
      ).toMatchObject({ ok: true });
    });

    it('die ganze Leiste braucht einen Text und prüft die Plätze nicht', () => {
      expect(lesen({ aufteilung: 'ganz', platz1: 'logo' })).toMatchObject({
        ok: false,
        feld: 'text0',
      });
      expect(lesen({ aufteilung: 'ganz', platz1: 'logo', text0: 'A' })).toMatchObject({
        ok: true,
        aufteilung: 'ganz',
      });
    });

    it('zu lange Texte lassen sich nicht speichern – geprüft für die Formate der Playlists', () => {
      const mittel = 'Garderobe im Erdgeschoss, Einlass über den Seiteneingang';
      expect(lesen({ text1: mittel })).toMatchObject({ ok: true });
      expect(lesen({ text1: mittel }, ['quer', 'hoch'])).toMatchObject({
        ok: false,
        feld: 'text1',
        fehler: expect.stringMatching(/^Zu lang fürs Hochformat \(etwa \d+ Zeichen\)/),
      });
      // with running texts it fits (up to twice the width)
      expect(lesen({ text1: mittel, lauftext: 'on' }, ['quer', 'hoch'])).toMatchObject({
        ok: true,
      });
    });

    it('Formate, Werte, Liste', () => {
      expect(formateVon([])).toEqual(['quer']);
      expect(formateVon([{ ausrichtung: 'hoch' }])).toEqual(['hoch']);
      expect(formateVon([{ ausrichtung: 'quer' }, { ausrichtung: 'beides' }])).toEqual([
        'quer',
        'hoch',
      ]);
      const texte = texteLesen([
        { text: 'A', symbol: 'wc', wichtig: true, bis: '2027-01-20' },
        { text: 'B', symbol: 'rakete', wichtig: true, bis: null },
        { text: '' },
        'kaputt',
      ]);
      expect(texte).toEqual([
        { text: 'A', symbol: 'wc', wichtig: true, bis: '2027-01-20' },
        { text: 'B', symbol: null, wichtig: false, bis: null },
      ]);
      expect(wichtigBis(texte, heute)).toBe('2027-01-20');
      expect(wichtigBis(texte, '2027-01-21')).toBeNull();
      expect(inhaltText({ plaetze: ['logo', 'text', 'uhr'], aufteilung: 'plaetze' })).toBe(
        'Logo · Texte · Uhr und Datum',
      );
      expect(inhaltText({ plaetze: ['logo', 'text', 'uhr'], aufteilung: 'ganz' })).toBe(
        'Ganze Leiste: Texte · Uhr',
      );
      const w = fussleisteWerte({
        name: 'Foyer',
        plaetze: ['logo', 'text', 'uhr'],
        aufteilung: 'plaetze',
        texte,
        takt_s: 8,
        lauftext: false,
      });
      expect(w.texte).toHaveLength(3);
      expect(w.texte[2]).toEqual({ text: '', symbol: '', wichtig: false, bis: '' });
      expect(w.takt_s).toBe('8');
    });
  });
});
