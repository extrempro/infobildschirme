import type { Manifest } from '@infobildschirme/manifest';
import { describe, expect, it } from 'vitest';
import {
  anzeigeFuer,
  codeGruppen,
  datumLang,
  logoQuelle,
  mitGaesten,
  playlistSchluessel,
  uhrzeit,
} from './wiedergabe.ts';

const P = '00000000-0000-4000-8000-000000000101';
const SHA = 'a'.repeat(64);

function manifest(): Manifest {
  return {
    schema: 1,
    bildschirm: {
      id: '00000000-0000-4000-8000-000000000001',
      kuerzel: 'S-01',
      name: 'Foyer links',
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
        name: 'Foyer',
        folien: [
          { id: '00000000-0000-4000-8000-000000000301', art: 'bild', dauer_ms: 10_000, datei: SHA },
        ],
      },
    ],
    dateien: [{ sha256: SHA, groesse: 10, mime: 'image/webp' }],
  };
}

describe('anzeigeFuer', () => {
  it('Playlist im Zeitfenster, Rückfall davor, aus in der Abschaltzeit', () => {
    const m = manifest();
    expect(anzeigeFuer(m, new Date('2027-01-13T10:00:00Z'))).toMatchObject({
      art: 'playlist',
      playlist: { id: P },
    });
    expect(anzeigeFuer(m, new Date('2027-01-13T05:30:00Z'))).toEqual({ art: 'rueckfall' }); // 06:30
    expect(anzeigeFuer(m, new Date('2027-01-13T22:30:00Z'))).toEqual({ art: 'aus' }); // 23:30
  });

  it('ohne Manifest oder mit leerer Playlist: Rückfall statt schwarz', () => {
    expect(anzeigeFuer(null, new Date())).toEqual({ art: 'rueckfall' });
    const m = manifest();
    m.playlists[0]!.folien = [];
    expect(anzeigeFuer(m, new Date('2027-01-13T10:00:00Z'))).toEqual({ art: 'rueckfall' });
  });
  it('Wegweiser ersetzt Playlist und Rückfall, nicht Abschaltzeit und Notfall', () => {
    const m = manifest();
    m.wegweiser = {
      id: '00000000-0000-4000-8000-000000000401',
      kopf_links: null,
      kopf_rechts: null,
      ebenen: [
        {
          id: '00000000-0000-4000-8000-000000000402',
          titel: 'Eingang',
          titel_en: null,
          symbole: [],
        },
      ],
    };
    expect(anzeigeFuer(m, new Date('2027-01-13T10:00:00Z')).art).toBe('wegweiser');
    expect(anzeigeFuer(m, new Date('2027-01-13T05:30:00Z')).art).toBe('wegweiser');
    expect(anzeigeFuer(m, new Date('2027-01-13T22:30:00Z'))).toEqual({ art: 'aus' });
    m.notfall = {
      id: '00000000-0000-4000-8000-000000000403',
      text: 'Bitte ruhig bleiben.',
      seit: '2027-01-13T09:00:00.000Z',
    };
    expect(anzeigeFuer(m, new Date('2027-01-13T10:00:00Z')).art).toBe('notfall');
  });
});

describe('Hilfen', () => {
  it('Schlüssel ändert sich mit den Folien', () => {
    const m = manifest();
    const vorher = playlistSchluessel(m.playlists[0]!);
    m.playlists[0]!.folien[0]!.dauer_ms = 15_000;
    expect(playlistSchluessel(m.playlists[0]!)).not.toBe(vorher);
  });

  it('Uhr und Datum deutsch in der Zeitzone des Bildschirms', () => {
    const d = new Date('2027-01-13T13:05:00Z');
    expect(uhrzeit(d, 'Europe/Berlin')).toBe('14:05');
    expect(datumLang(d, 'Europe/Berlin')).toBe('Mittwoch, 13. Januar 2027');
  });

  it('Code in zwei Gruppen', () => {
    expect(codeGruppen('AB3K7M')).toBe('AB3 K7M');
    expect(codeGruppen('')).toBe('');
  });
});

describe('logoQuelle', () => {
  const sha = 'a'.repeat(64);
  it('nimmt das Logo der Verwaltung vor dem des Geräts', () => {
    expect(logoQuelle({ darstellung: { logo: sha } }, true)).toBe(`medien/${sha}`);
    expect(logoQuelle({ darstellung: { logo: sha } }, false)).toBe(`medien/${sha}`);
  });
  it('sonst das Logo des Geräts, ohne beides keins', () => {
    expect(logoQuelle({ darstellung: {} }, true)).toBe('logo');
    expect(logoQuelle(null, true)).toBe('logo');
    expect(logoQuelle(null, false)).toBeNull();
    expect(logoQuelle({ darstellung: null }, false)).toBeNull();
  });
});

describe('mitGaesten', () => {
  it('mischt die Playlist eines anderen Bereichs im Zeitfenster', () => {
    const eigene = {
      id: '00000000-0000-4000-8000-000000000501',
      name: 'Eigene',
      folien: [1, 2, 3, 4].map((n) => ({
        id: `00000000-0000-4000-8000-00000000060${n}`,
        art: 'bild' as const,
        dauer_ms: 8000,
        datei: 'a'.repeat(64),
      })),
    };
    const gast = {
      id: '00000000-0000-4000-8000-000000000502',
      name: 'Gast',
      folien: [
        {
          id: '00000000-0000-4000-8000-000000000701',
          art: 'bild' as const,
          dauer_ms: 8000,
          datei: 'b'.repeat(64),
        },
      ],
    };
    const m = {
      playlists: [eigene, gast],
      mitnutzung: [
        {
          id: '00000000-0000-4000-8000-000000000801',
          playlist: gast.id,
          tage: [3],
          von: '08:00',
          bis: '16:00',
          haeufigkeit: 3 as const,
        },
      ],
    };
    // Wednesday 13.01.2027 10:00 in Berlin
    const p = mitGaesten(eigene, m, new Date('2027-01-13T09:00:00Z'), 'Europe/Berlin');
    expect(p.folien.map((f) => f.id.slice(-3))).toEqual(['601', '602', '701', '603', '604', '701']);
    // outside the window: unchanged, same object
    expect(mitGaesten(eigene, m, new Date('2027-01-13T17:00:00Z'), 'Europe/Berlin')).toBe(eigene);
  });
});
