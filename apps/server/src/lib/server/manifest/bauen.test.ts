import { manifestPruefen } from '@infobildschirme/manifest';
import { describe, expect, it } from 'vitest';
import { manifestFuer, manifestVersion, type Bestand } from './bauen.ts';

const ID = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`;
const SHA = (c: string) => c.repeat(64);

function bestand(): Bestand {
  return {
    bildschirme: [
      {
        id: ID(1),
        nummer: 3,
        name: 'Foyer',
        ausrichtung: 'quer',
        aufloesung: '1920x1080',
        gruppe_id: ID(10),
        abschalt_von: '23:00',
        abschalt_bis: '06:00',
        abschalt_wochenende: true,
      },
      {
        id: ID(2),
        nummer: 4,
        name: 'Stele',
        ausrichtung: 'hoch',
        aufloesung: '1920x1080',
        gruppe_id: ID(10),
        abschalt_von: null,
        abschalt_bis: null,
        abschalt_wochenende: false,
      },
    ],
    eintraege: [
      {
        id: ID(20),
        gruppe_id: ID(10),
        playlist_id: ID(30),
        tage: [1, 2, 3, 4, 5, 6, 7],
        von: '07:00',
        bis: '22:00',
        gueltig_ab: null,
        gueltig_bis: null,
      },
    ],
    playlists: [{ id: ID(30), name: 'Foyer', ausrichtung: 'beides' }],
    folien: [
      // image with both variants
      {
        playlist_id: ID(30),
        id: ID(40),
        art: 'bild',
        dauer_ms: 8000,
        art_variante: 'hoch',
        sha256: SHA('b'),
        mime: 'image/webp',
        groesse: '10',
        datei_dauer_ms: null,
      },
      {
        playlist_id: ID(30),
        id: ID(40),
        art: 'bild',
        dauer_ms: 8000,
        art_variante: 'quer',
        sha256: SHA('a'),
        mime: 'image/webp',
        groesse: '10',
        datei_dauer_ms: null,
      },
      // landscape video only
      {
        playlist_id: ID(30),
        id: ID(41),
        art: 'video',
        dauer_ms: null,
        art_variante: 'quer',
        sha256: SHA('c'),
        mime: 'video/mp4',
        groesse: '99',
        datei_dauer_ms: 12_345,
      },
    ],
  };
}

describe('manifestFuer', () => {
  it('nimmt die Fassung passend zur Ausrichtung und überspringt fehlende', () => {
    const b = bestand();
    const quer = manifestPruefen(manifestFuer(b.bildschirme[0]!, b));
    expect(quer.bildschirm).toMatchObject({
      kuerzel: 'S-03',
      aufloesung: { breite: 1920, hoehe: 1080 },
    });
    expect(quer.abschaltzeit).toEqual({ aus_ab: '23:00', an_um: '06:00', wochenende: true });
    expect(quer.playlists[0]!.folien.map((f) => [f.datei, f.dauer_ms])).toEqual([
      [SHA('a'), 8000],
      [SHA('c'), 12_345],
    ]);
    expect(quer.dateien.map((d) => d.sha256)).toEqual([SHA('a'), SHA('c')]);

    const hoch = manifestPruefen(manifestFuer(b.bildschirme[1]!, b));
    expect(hoch.bildschirm.aufloesung).toEqual({ breite: 1080, hoehe: 1920 });
    expect(hoch.abschaltzeit).toBeNull();
    expect(hoch.playlists[0]!.folien.map((f) => f.datei)).toEqual([SHA('b')]);
  });

  it('eine Playlist nur im Querformat bleibt auf Hochformat-Bildschirmen leer', () => {
    const b = bestand();
    b.playlists[0]!.ausrichtung = 'quer';
    const hoch = manifestFuer(b.bildschirme[1]!, b);
    expect(hoch.playlists[0]!.folien).toEqual([]);
    expect(hoch.zeitplan).toHaveLength(1);
  });

  it('Bildschirme anderer Gruppen bekommen die Einträge nicht', () => {
    const b = bestand();
    b.bildschirme[0]!.gruppe_id = ID(11);
    const m = manifestFuer(b.bildschirme[0]!, b);
    expect(m.zeitplan).toEqual([]);
    expect(m.playlists).toEqual([]);
  });

  it('die Version hängt nur vom Inhalt ab', () => {
    expect(manifestVersion('{"a":1}')).toBe(manifestVersion('{"a":1}'));
    expect(manifestVersion('{"a":1}')).not.toBe(manifestVersion('{"a":2}'));
    expect(manifestVersion('x')).toMatch(/^[0-9a-f]{32}$/);
  });
});
