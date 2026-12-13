import type { BausteinZone, Manifest, SeiteFolie } from '@infobildschirme/manifest';
import { describe, expect, it } from 'vitest';
import {
  naechsteHeute,
  premiereDaten,
  seitenProduktionen,
  seiteZeigbar,
  termineListe,
  wocheTage,
} from './seite.ts';

const id = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`;
const X = id(401);
const Y = id(402);
const SHA = 'a'.repeat(64);

function manifest(): Manifest {
  return {
    schema: 1,
    bildschirm: {
      id: id(1),
      kuerzel: 'S-01',
      name: 'Foyer',
      ausrichtung: 'quer',
      aufloesung: { breite: 1920, hoehe: 1080 },
      zeitzone: 'Europe/Berlin',
    },
    layout: { art: 'vollbild', zonen: [{ id: 'haupt' }] },
    abschaltzeit: null,
    zeitplan: [],
    playlists: [],
    dateien: [{ sha256: SHA, groesse: 1, mime: 'image/webp' }],
    spielplan: {
      stand: null,
      produktionen: [
        {
          id: X,
          titel: 'Produktion X',
          untertitel: 'Oper in drei Akten',
          leitung: [
            { rolle: 'Musikalische Leitung', namen: ['[Name]'] },
            { rolle: 'Inszenierung', namen: ['[Name]', '[Name]'] },
          ],
          bild: { datei: SHA, nachweis: '[Name]', alt: 'Szene' },
        },
        { id: Y, titel: 'Produktion Y', untertitel: null, leitung: [], bild: null },
      ],
      termine: [
        // Wed 13.1.2027 19:30 and Sat 16.1. 19:00 (UTC+1)
        t('101', X, '2027-01-13T18:30:00Z', 'Großes Haus', 'Premiere', 'Restkarten'),
        t('102', X, '2027-01-16T18:00:00Z', 'Großes Haus', null, null),
        t('103', X, '2027-01-17T15:00:00Z', 'Großes Haus', null, 'Ausverkauft'),
        t('201', Y, '2027-01-13T17:00:00Z', 'Studio', null, null),
        t('202', Y, '2027-01-13T10:00:00Z', 'Studio', null, null),
      ],
    },
  };
}

function t(
  nr: string,
  produktion: string,
  beginn: string,
  spielstaette: string | null,
  hinweis: string | null,
  kartenstatus: 'Ausverkauft' | 'Restkarten' | null,
) {
  return { id: nr, produktion, beginn, ende: null, spielstaette, kartenstatus, hinweis };
}

// Wed 13.1.2027 12:00 in Berlin
const jetzt = new Date('2027-01-13T11:00:00Z');
type Z<B> = Extract<BausteinZone, { baustein: B }>;
const termine = (z: Partial<Z<'termine'>> = {}): Z<'termine'> => ({
  art: 'baustein',
  baustein: 'termine',
  spielstaette: null,
  sparte: null,
  produktion: null,
  kartenstatus: true,
  ...z,
});
const seite = (zonen: SeiteFolie['zonen']): SeiteFolie => ({
  id: id(500),
  art: 'seite',
  dauer_ms: 10_000,
  raster: 'vollbild',
  zonen,
});

describe('termineListe', () => {
  it('zeigt kommende Termine einer Produktion ohne Titel, mit Marken', () => {
    const l = termineListe(manifest(), termine({ produktion: X }), jetzt);
    expect(l.map((t) => [t.id, t.titel, t.marke])).toEqual([
      ['101', null, 'premiere'],
      ['102', null, null],
      ['103', null, 'ausverkauft'],
    ]);
    expect(l[0]).toMatchObject({ uhrzeit: '19:30', hinweis: 'Premiere · Restkarten' });
  });
  it('filtert nach Spielstätte und blendet den Kartenstatus aus', () => {
    const m = manifest();
    expect(
      termineListe(m, termine({ spielstaette: ' studio ' }), jetzt).map((t) => [t.id, t.titel]),
    ).toEqual([['201', 'Produktion Y']]);
    const ohne = termineListe(m, termine({ produktion: X, kartenstatus: false }), jetzt);
    expect(ohne.map((t) => t.marke)).toEqual(['premiere', null, null]);
    expect(ohne[2]!.hinweis).toBeNull();
  });
});

describe('wocheTage', () => {
  it('diese Woche: heute bis Sonntag, spielfreie Tage bleiben', () => {
    const w = wocheTage(manifest(), { art: 'baustein', baustein: 'woche', woche: 'diese' }, jetzt);
    expect(w).toHaveLength(5);
    expect(w.map((t) => t.termine.length)).toEqual([2, 0, 0, 1, 1]);
    expect(w[0]!.tag).toMatch(/^Mi 13\.1\./);
  });
  it('nächste Woche: Montag bis Sonntag', () => {
    const w = wocheTage(
      manifest(),
      { art: 'baustein', baustein: 'woche', woche: 'naechste' },
      jetzt,
    );
    expect(w).toHaveLength(7);
    expect(w[0]!.tag).toMatch(/^Mo 18\.1\./);
    expect(w.every((t) => t.termine.length === 0)).toBe(true);
  });
});

describe('premiereDaten', () => {
  const z: Z<'premiere'> = {
    art: 'baustein',
    baustein: 'premiere',
    produktion: X,
    beginn: '2027-01-13T18:30:00Z',
  };
  it('zählt die Tage bis zur Premiere und nennt Ort und Zeit', () => {
    expect(premiereDaten(manifest(), z, new Date('2027-01-10T09:00:00Z'))).toMatchObject({
      titel: 'Produktion X',
      ort: 'Großes Haus',
      tage: 3,
    });
    expect(premiereDaten(manifest(), z, jetzt)).toMatchObject({ tage: 0 });
  });
  it('nichts, wenn keine bekannt oder schon begonnen', () => {
    expect(premiereDaten(manifest(), { ...z, produktion: null, beginn: null }, jetzt)).toBeNull();
    expect(premiereDaten(manifest(), z, new Date('2027-01-13T19:00:00Z'))).toBeNull();
  });
});

describe('naechsteHeute und seiteZeigbar', () => {
  it('nennt die nächste Vorstellung von heute', () => {
    expect(naechsteHeute(manifest(), jetzt)).toMatchObject({ id: '201', titel: 'Produktion Y' });
    expect(naechsteHeute(manifest(), new Date('2027-01-13T22:00:00Z'))).toBeNull();
  });
  it('lässt die Vorstellung weg, wenn eine andere Zone ihre Produktion zeigt (0.86.0)', () => {
    expect(naechsteHeute(manifest(), jetzt, [Y])).toBeNull();
    expect(naechsteHeute(manifest(), jetzt, [X])).toMatchObject({ titel: 'Produktion Y' });
    expect(
      seitenProduktionen([
        { art: 'baustein', baustein: 'produktion', produktion: X },
        { art: 'baustein', baustein: 'premiere', produktion: null, beginn: null },
        {
          art: 'baustein',
          baustein: 'termine',
          spielstaette: null,
          sparte: null,
          produktion: Y,
          kartenstatus: true,
        },
        { art: 'baustein', baustein: 'woche', woche: 'diese' },
      ]),
    ).toEqual([X, Y]);
  });
  it('überspringt leere Heute-Seiten und verlorene Produktionen', () => {
    const m = manifest();
    const heute = (spielstaette: string | null): Z<'heute'> => ({
      art: 'baustein',
      baustein: 'heute',
      spielstaette,
      leer: 'ueberspringen',
    });
    expect(seiteZeigbar(m, seite([heute(null)]), jetzt)).toBe(true);
    expect(seiteZeigbar(m, seite([heute('Spielstätte Z')]), jetzt)).toBe(false);
    expect(
      seiteZeigbar(
        m,
        seite([{ art: 'baustein', baustein: 'produktion', produktion: id(999) }]),
        jetzt,
      ),
    ).toBe(false);
    expect(
      seiteZeigbar(
        m,
        seite([{ art: 'text', oberzeile: null, titel: 'T', text: null, hinweis: null }]),
        jetzt,
      ),
    ).toBe(true);
  });
});
