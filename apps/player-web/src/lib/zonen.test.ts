import type { Manifest } from '@infobildschirme/manifest';
import { hauptAusrichtung } from '@infobildschirme/manifest';
import { describe, expect, it } from 'vitest';
import { heuteListe, naechsteVorstellung, wocheListe } from './zonen.ts';

// 13.01.2027 is a Wednesday; Europe/Berlin is UTC+1.
const um = (tag: string, zeit: string) => new Date(`${tag}T${zeit}:00+01:00`).toISOString();
const id = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`;

function manifest(): Manifest {
  const termin = (n: number, beginn: string, produktion = id(401)) => ({
    id: `t${n}`,
    produktion,
    beginn,
    ende: null,
    spielstaette: 'Spielstätte A',
    kartenstatus: null,
    hinweis: null,
  });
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
    dateien: [],
    spielplan: {
      stand: null,
      produktionen: [
        { id: id(401), titel: 'Produktion X', untertitel: null, leitung: [], bild: null },
        { id: id(402), titel: 'Produktion Y', untertitel: null, leitung: [], bild: null },
      ],
      termine: [
        termin(1, um('2027-01-13', '11:00')),
        termin(2, um('2027-01-13', '19:30'), id(402)),
        termin(3, um('2027-01-14', '19:00')),
        termin(4, um('2027-01-16', '18:00'), id(402)),
        termin(5, um('2027-01-25', '19:00')),
        termin(6, um('2027-01-13', '20:00'), id(999)),
      ],
    },
  } as Manifest;
}

describe('Zonen', () => {
  const jetzt = new Date(um('2027-01-13', '12:00'));
  it('heute: nur noch kommende Vorstellungen mit bekannter Produktion', () => {
    expect(heuteListe(manifest(), jetzt)).toEqual([
      { id: 't2', uhrzeit: '19:30', titel: 'Produktion Y', ort: 'Spielstätte A' },
    ]);
    expect(naechsteVorstellung(manifest(), jetzt)?.titel).toBe('Produktion Y');
    expect(naechsteVorstellung(manifest(), new Date(um('2027-01-13', '20:00')))).toBeNull();
  });
  it('Woche: sieben Kalendertage, nach Tag, ohne leere Tage', () => {
    const w = wocheListe(manifest(), jetzt);
    expect(w.map((t) => t.tag)).toEqual(['Heute', 'Morgen', 'Sa 16.1.']);
    expect(w[2]!.termine[0]).toMatchObject({ uhrzeit: '18:00', titel: 'Produktion Y' });
  });
  it('„Medien + Infos“ dreht die Hauptzone', () => {
    expect(hauptAusrichtung('geteilt', 'quer')).toBe('hoch');
    expect(hauptAusrichtung('geteilt', 'hoch')).toBe('quer');
    expect(hauptAusrichtung('seitenleiste', 'hoch')).toBe('hoch');
  });
});
