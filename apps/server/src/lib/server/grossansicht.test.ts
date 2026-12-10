import type { Manifest } from '@infobildschirme/manifest';
import { describe, expect, it } from 'vitest';
import { sollAnzeige } from './grossansicht.ts';

const P = '00000000-0000-4000-8000-000000000101';
const SHA = 'a'.repeat(64);

function manifest(): Manifest {
  return {
    schema: 1,
    bildschirm: {
      id: '00000000-0000-4000-8000-000000000001',
      kuerzel: 'S-01',
      name: '[Bildschirm]',
      ausrichtung: 'quer',
      aufloesung: { breite: 1920, hoehe: 1080 },
      zeitzone: 'Europe/Berlin',
    },
    layout: { art: 'vollbild', zonen: [{ id: 'haupt' }] },
    abschaltzeit: { aus_ab: '23:00', an_um: '06:00', wochenende: false },
    zeitplan: [
      {
        id: '00000000-0000-4000-8000-000000000201',
        art: 'standard',
        modus: 'fest',
        playlist_id: P,
        tage: [1, 2, 3, 4, 5, 6, 7],
        von: '07:00',
        bis: '22:00',
        gueltig_ab: null,
        gueltig_bis: null,
      },
    ],
    playlists: [
      {
        id: P,
        name: 'Playlist A',
        folien: [
          { id: '00000000-0000-4000-8000-000000000301', art: 'bild', dauer_ms: 10_000, datei: SHA },
        ],
      },
    ],
    dateien: [{ sha256: SHA, groesse: 10, mime: 'image/webp' }],
  };
}

describe('sollAnzeige', () => {
  it('Playlist jetzt, als Nächstes der Rückfall um 22:00', () => {
    const s = sollAnzeige(manifest(), new Date('2027-01-13T10:00:00Z')); // 11:00
    expect(s.jetzt).toEqual({
      ebene: 'Fester Eintrag',
      text: 'Playlist A',
      playlistId: P,
      folien: 1,
    });
    expect(s.naechstes?.ab.toISOString()).toBe('2027-01-13T21:00:00.000Z');
    expect(s.naechstes?.anzeige.text).toBe('Rückfall (Logo, Uhr, Datum)');
  });

  it('in der Abschaltzeit: als Nächstes der nächste Morgen', () => {
    const s = sollAnzeige(manifest(), new Date('2027-01-13T22:30:00Z')); // 23:30
    expect(s.jetzt).toMatchObject({ ebene: 'Abschaltzeit', text: 'Display aus' });
    expect(s.naechstes?.ab.toISOString()).toBe('2027-01-14T05:00:00.000Z'); // 06:00
  });

  it('Notfall hält; leere Playlist zeigt den Rückfall', () => {
    const m = manifest();
    m.notfall = {
      id: '00000000-0000-4000-8000-000000000401',
      text: 'Bitte das Haus verlassen.',
      seit: '2027-01-13T09:00:00Z',
    };
    expect(sollAnzeige(m, new Date('2027-01-13T10:00:00Z'))).toEqual({
      jetzt: { ebene: 'Notfall', text: 'Notfall-Meldung', playlistId: null, folien: null },
      naechstes: null,
    });
    const leer = manifest();
    leer.playlists[0]!.folien = [];
    expect(sollAnzeige(leer, new Date('2027-01-13T10:00:00Z')).jetzt.text).toContain('Rückfall');
  });
});
