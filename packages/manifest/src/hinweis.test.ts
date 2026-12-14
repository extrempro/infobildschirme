import { describe, expect, it } from 'vitest';
import { HINWEIS_TEXT_MAX, HINWEIS_TITEL_MAX, hinweisFolieSchema, hinweisSchema } from './index.ts';

const hinweis = (x: Record<string, unknown> = {}) => ({
  id: '00000000-0000-4000-8000-000000000001',
  art: 'band',
  titel: 'Garderobe',
  text: null,
  symbol: null,
  ab: '2027-03-01T08:00:00Z',
  bis: '2027-03-31T22:00:00Z',
  ...x,
});

describe('Hinweis im Manifest (0.98.0)', () => {
  it('nimmt Band und Folie mit Titel, Text, Symbol, ab und bis', () => {
    expect(hinweisSchema.safeParse(hinweis()).success).toBe(true);
    expect(
      hinweisSchema.safeParse(hinweis({ art: 'folie', text: 'Bitte unten.', symbol: 'wc' }))
        .success,
    ).toBe(true);
  });

  it('lehnt Leeres, Überlanges, fremde Symbole, falsche Zeiten und Unbekanntes ab', () => {
    const nein = (x: Record<string, unknown>) =>
      expect(hinweisSchema.safeParse(hinweis(x)).success).toBe(false);
    nein({ titel: '' });
    nein({ titel: 'x'.repeat(HINWEIS_TITEL_MAX + 1) });
    nein({ text: 'x'.repeat(HINWEIS_TEXT_MAX + 1) });
    nein({ symbol: 'einlass' });
    nein({ art: 'laufschrift' });
    nein({ bis: '2027-03-31' });
    nein({ bis: '2027-02-01T00:00:00Z' });
    nein({ extra: true });
  });

  it('die Folie, die der Player daraus baut, ist eine Vorlagen-Folie', () => {
    expect(
      hinweisFolieSchema.safeParse({
        ...hinweis(),
        art: 'vorlage',
        vorlage: 'hinweis',
        dauer_ms: 10_000,
      }).success,
    ).toBe(true);
  });
});
