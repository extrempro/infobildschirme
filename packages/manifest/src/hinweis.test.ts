import { describe, expect, it } from 'vitest';
import { HINWEIS_TEXT_MAX, HINWEIS_TITEL_MAX, hinweisFolieSchema } from './index.ts';

const folie = (x: Record<string, unknown> = {}) => ({
  id: '00000000-0000-4000-8000-000000000001',
  art: 'vorlage',
  vorlage: 'hinweis',
  dauer_ms: 10_000,
  titel: 'Garderobe',
  text: null,
  symbol: null,
  bis: '2027-03-31',
  ...x,
});

describe('Hinweis-Folie (0.76.0)', () => {
  it('nimmt Titel, Text, Symbol und „gilt bis“', () => {
    expect(hinweisFolieSchema.safeParse(folie()).success).toBe(true);
    expect(
      hinweisFolieSchema.safeParse(folie({ text: 'Bitte unten.', symbol: 'wc' })).success,
    ).toBe(true);
  });

  it('lehnt Leeres, Überlanges, fremde Symbole und Unbekanntes ab', () => {
    const nein = (x: Record<string, unknown>) =>
      expect(hinweisFolieSchema.safeParse(folie(x)).success).toBe(false);
    nein({ titel: '' });
    nein({ titel: 'x'.repeat(HINWEIS_TITEL_MAX + 1) });
    nein({ text: 'x'.repeat(HINWEIS_TEXT_MAX + 1) });
    nein({ symbol: 'einlass' });
    nein({ bis: '31.03.2027' });
    nein({ extra: true });
  });
});
