import { describe, expect, it } from 'vitest';
import { fussleisteSchema } from './seite.ts';
import { fussPruefungText, fussTextPruefen, textBreiteEm } from './fusstext.ts';

const t = (text: string, e: { symbol?: string | null; wichtig?: boolean } = {}) => ({
  text,
  symbol: e.symbol ?? null,
  wichtig: e.wichtig ?? false,
});
const quer = { format: 'quer' as const, ganz: false, lauftext: false };

describe('Länge der Fußtexte', () => {
  it('schätzt schmale Zeichen schmaler als breite, das Symbol zählt mit', () => {
    expect(textBreiteEm('iiii', false)).toBeLessThan(textBreiteEm('MMMM', false));
    expect(textBreiteEm('WC', true)).toBeGreaterThan(textBreiteEm('WC', false));
  });

  it('passt, passt kleiner, läuft oder ist zu lang', () => {
    expect(fussTextPruefen(t('Garderobe im Erdgeschoss'), quer)).toEqual({
      art: 'passt',
      stufe: 0,
    });
    const mittel = 'Garderobe im Erdgeschoss, Einlass über den Seiteneingang';
    expect(fussTextPruefen(t(mittel), quer)).toMatchObject({ art: 'passt', stufe: 1 });
    expect(fussTextPruefen(t(mittel), { ...quer, ganz: true })).toEqual({
      art: 'passt',
      stufe: 0,
    });
    const lang =
      'Kantine heute bis 14 Uhr geöffnet, danach Getränke und Snacks am Automaten im Erdgeschoss';
    expect(fussTextPruefen(t(lang), { ...quer, format: 'hoch' })).toMatchObject({ art: 'zu' });
    expect(fussTextPruefen(t(lang), { ...quer, lauftext: true })).toMatchObject({ art: 'lauf' });
    // important texts take the whole strip and never run
    expect(
      fussTextPruefen(t(lang, { wichtig: true }), { format: 'hoch', ganz: false, lauftext: true }),
    ).toMatchObject({ art: 'zu' });
  });

  it('Texte für den Editor', () => {
    expect(fussPruefungText({ art: 'passt', stufe: 0 })).toBe('passt');
    expect(fussPruefungText({ art: 'passt', stufe: 1 })).toBe(
      'passt in kleinerer Schrift (Stufe 2 von 3)',
    );
    expect(fussPruefungText({ art: 'lauf', laufzeit_s: 12 })).toBe(
      'läuft (zu lang für eine Zeile)',
    );
    expect(fussPruefungText({ art: 'zu', zuviel: 1 })).toBe('etwa 1 Zeichen zu lang');
    expect(fussPruefungText({ art: 'zu', zuviel: 9 })).toBe('etwa 9 Zeichen zu lang');
  });
});

describe('fussleisteSchema (0.89.0)', () => {
  it('nimmt Texte, Aufteilung, Takt und Lauftext; nur ein wichtiger Text', () => {
    const f = {
      plaetze: ['logo', 'text', 'uhr'],
      aufteilung: 'ganz',
      texte: [
        {
          text: 'Einlass über den Seiteneingang',
          symbol: 'einlass',
          wichtig: true,
          bis: '2027-01-20',
        },
        { text: 'Garderobe oben', symbol: null, wichtig: false, bis: null },
      ],
      takt_s: 15,
      lauftext: true,
    };
    expect(fussleisteSchema.safeParse(f).success).toBe(true);
    expect(fussleisteSchema.safeParse({ ...f, takt_s: 5 }).success).toBe(false);
    expect(
      fussleisteSchema.safeParse({
        ...f,
        texte: f.texte.map((x) => ({ ...x, wichtig: true, bis: '2027-01-20' })),
      }).success,
    ).toBe(false);
    expect(
      fussleisteSchema.safeParse({
        ...f,
        texte: [{ text: 'x'.repeat(81), symbol: null, wichtig: false, bis: null }],
      }).success,
    ).toBe(false);
    expect(
      fussleisteSchema.safeParse({ ...f, texte: [{ ...f.texte[0], symbol: 'rakete' }] }).success,
    ).toBe(false);
  });
});
