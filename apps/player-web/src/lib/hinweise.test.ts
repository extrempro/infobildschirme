import type { Folie, Hinweis } from '@infobildschirme/manifest';
import { describe, expect, it } from 'vitest';
import { bandHinweise, hinweisAktiv, mitHinweisen } from './hinweise.ts';

const bild = (n: number): Folie => ({
  id: `00000000-0000-4000-8000-00000000000${n}`,
  art: 'bild',
  dauer_ms: 8000,
  datei: String(n).repeat(64),
});
const hinweis = (id: string, x: Partial<Hinweis> = {}): Hinweis => ({
  id: `00000000-0000-4000-8000-0000000001${id}`,
  art: 'folie',
  titel: `Hinweis ${id}`,
  text: null,
  symbol: null,
  ab: '2027-03-01T08:00:00Z',
  bis: '2027-03-02T23:00:00Z',
  ...x,
});

describe('Hinweise im Player', () => {
  it('läuft von „ab“ bis vor „bis“', () => {
    const h = hinweis('01');
    expect(hinweisAktiv(h, new Date('2027-03-01T07:59:59Z'))).toBe(false);
    expect(hinweisAktiv(h, new Date('2027-03-01T08:00:00Z'))).toBe(true);
    expect(hinweisAktiv(h, new Date('2027-03-02T22:59:59Z'))).toBe(true);
    expect(hinweisAktiv(h, new Date('2027-03-02T23:00:00Z'))).toBe(false);
  });

  it('Band: nur laufende Bänder', () => {
    const m = {
      hinweise: [
        hinweis('01', { art: 'band' }),
        hinweis('02'),
        hinweis('03', { art: 'band', ab: '2027-03-05T00:00:00Z', bis: '2027-03-06T00:00:00Z' }),
      ],
    } as never;
    expect(bandHinweise(m, new Date('2027-03-01T12:00:00Z')).map((h) => h.titel)).toEqual([
      'Hinweis 01',
    ]);
  });

  it('Folie: nach jeder dritten Folie und nach der letzten, abwechselnd', () => {
    const r = mitHinweisen([1, 2, 3, 4, 5].map(bild), [hinweis('01'), hinweis('02')]);
    expect(r.herkunft).toEqual([0, 1, 2, -1, 3, 4, -1]);
    expect(r.folien.filter((f) => f.art === 'vorlage').map((f) => 'titel' in f && f.titel)).toEqual(
      ['Hinweis 01', 'Hinweis 02'],
    );
  });

  it('Folie: übrige Hinweise am Ende; ohne Hinweise bleibt alles, Bänder zählen nicht', () => {
    expect(mitHinweisen([bild(1)], [hinweis('01'), hinweis('02')]).herkunft).toEqual([0, -1, -1]);
    expect(mitHinweisen([bild(1), bild(2)], [hinweis('01', { art: 'band' })]).herkunft).toEqual([
      0, 1,
    ]);
    expect(mitHinweisen([], [hinweis('01')]).folien).toEqual([]);
  });
});
