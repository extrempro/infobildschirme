import type { Folie, Manifest } from '@infobildschirme/manifest';
import { describe, expect, it } from 'vitest';
import { folienBezug, fussVorstellung } from './fussleiste.ts';

const id = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`;
const X = id(401);
const Y = id(402);

function manifest(): Manifest {
  return {
    schema: 1,
    bildschirm: {
      id: id(1),
      kuerzel: 'S-01',
      name: 'Bildschirm A',
      ausrichtung: 'quer',
      aufloesung: { breite: 1920, hoehe: 1080 },
      zeitzone: 'Europe/Berlin',
    },
    layout: { art: 'vollbild', zonen: [{ id: 'haupt' }] },
    abschaltzeit: null,
    zeitplan: [],
    playlists: [],
    dateien: [],
    spielplan: {
      stand: null,
      produktionen: [
        { id: X, titel: 'Produktion X', untertitel: null, leitung: [], bild: null },
        { id: Y, titel: 'Produktion Y', untertitel: null, leitung: [], bild: null },
      ],
      termine: [
        // Wed 13.1.2027 18:00, Thu 14.1. 19:30, Sat 16.1. 19:00 (UTC+1)
        t('1', Y, '2027-01-13T17:00:00Z', 'Spielstätte B'),
        t('2', X, '2027-01-14T18:30:00Z', 'Spielstätte A'),
        t('3', Y, '2027-01-16T18:00:00Z', null),
      ],
    },
  };
}

function t(nr: string, produktion: string, beginn: string, spielstaette: string | null) {
  return {
    id: nr,
    produktion,
    beginn,
    ende: null,
    spielstaette,
    kartenstatus: null,
    hinweis: null,
  };
}

// Wed 13.1.2027 12:00 in Berlin
const jetzt = new Date('2027-01-13T11:00:00Z');

describe('fussVorstellung', () => {
  it('nennt die nächste Vorstellung von heute', () => {
    expect(fussVorstellung(manifest(), jetzt)).toEqual({
      wann: 'Heute 18:00',
      titel: 'Produktion Y',
      ort: 'Spielstätte B',
    });
  });
  it('bleibt nach der letzten Vorstellung des Tages nicht leer', () => {
    expect(fussVorstellung(manifest(), new Date('2027-01-13T18:00:00Z'))).toMatchObject({
      wann: 'Morgen 19:30',
      titel: 'Produktion X',
    });
    expect(fussVorstellung(manifest(), new Date('2027-01-14T20:00:00Z'))).toMatchObject({
      wann: 'Sa 16.1. 19:00',
      ort: null,
    });
  });
  it('lässt Produktionen der Folie und heutige Vorstellungen bei Tageslisten weg', () => {
    expect(fussVorstellung(manifest(), jetzt, { produktionen: [Y], heute: false })).toMatchObject({
      titel: 'Produktion X',
      wann: 'Morgen 19:30',
    });
    expect(fussVorstellung(manifest(), jetzt, { produktionen: [], heute: true })).toMatchObject({
      titel: 'Produktion X',
    });
    expect(fussVorstellung(manifest(), jetzt, { produktionen: [X, Y], heute: false })).toBeNull();
  });
  it('ist ohne kommende Vorstellung leer', () => {
    expect(fussVorstellung(manifest(), new Date('2027-02-01T10:00:00Z'))).toBeNull();
    expect(fussVorstellung({ ...manifest(), spielplan: undefined }, jetzt)).toBeNull();
  });
});

describe('folienBezug', () => {
  it('liest Produktionen und Tageslisten aus der Folie', () => {
    const fokus = {
      id: id(10),
      art: 'vorlage',
      vorlage: 'fokus',
      dauer_ms: 10_000,
      produktion: X,
    } as unknown as Folie;
    expect(folienBezug(fokus)).toEqual({ produktionen: [X], heute: false });
    const heute = { id: id(11), art: 'vorlage', vorlage: 'heute', dauer_ms: 10_000 } as Folie;
    expect(folienBezug(heute)).toEqual({ produktionen: [], heute: true });
    const seite = {
      id: id(12),
      art: 'seite',
      dauer_ms: 10_000,
      raster: 'seite',
      zonen: [
        { art: 'baustein', baustein: 'produktion', produktion: Y },
        { art: 'baustein', baustein: 'woche', woche: 'diese' },
      ],
    } as unknown as Folie;
    expect(folienBezug(seite)).toEqual({ produktionen: [Y], heute: true });
    expect(folienBezug(undefined)).toEqual({ produktionen: [], heute: false });
  });
});
