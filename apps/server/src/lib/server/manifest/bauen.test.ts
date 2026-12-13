import { manifestPruefen } from '@infobildschirme/manifest';
import { describe, expect, it } from 'vitest';
import {
  versionHinweis,
  auswahlFolien,
  ausnahmenFuer,
  faehigkeiten,
  notfallFuer,
  kartenstatus,
  manifestFuer,
  manifestVersion,
  terminHinweis,
  type AusnahmeZeile,
  type Bestand,
  type KampagneZeile,
} from './bauen.ts';

const ID = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`;
const SHA = (c: string) => c.repeat(64);

function bestand(): Bestand {
  return {
    bildschirme: [
      {
        id: ID(1),
        bereich_id: ID(90),
        standort_id: ID(80),
        nummer: 3,
        name: 'Foyer',
        ausrichtung: 'quer',
        drehung: 0,
        aufloesung: '1920x1080',
        gruppe_id: ID(10),
        abschalt_von: '23:00',
        abschalt_bis: '06:00',
        abschalt_wochenende: true,
        abschalt_verlaengern: false,
        abschalt_spielstaetten: ['Spielstätte A'],
        einlass_minuten: 60,
        player_version: 'infobildschirme-agent/dev',
        update_ring: 2,
      },
      {
        id: ID(2),
        bereich_id: ID(90),
        standort_id: ID(81),
        nummer: 4,
        name: 'Stele',
        ausrichtung: 'hoch',
        drehung: 270,
        aufloesung: '1920x1080',
        gruppe_id: ID(10),
        abschalt_von: null,
        abschalt_bis: null,
        abschalt_wochenende: false,
        abschalt_verlaengern: false,
        abschalt_spielstaetten: [],
        einlass_minuten: 60,
        player_version: 'infobildschirme-agent/dev',
        update_ring: 2,
      },
    ],
    eintraege: [
      {
        id: ID(20),
        gruppe_id: ID(10),
        playlist_id: ID(30),
        art: 'standard',
        modus: 'fest',
        tage: [1, 2, 3, 4, 5, 6, 7],
        von: '07:00',
        bis: '22:00',
        datum: null,
        gueltig_ab: null,
        gueltig_bis: null,
      },
    ],
    playlists: [{ id: ID(30), name: 'Foyer', ausrichtung: 'beides' }],
    folien: [
      // image with both variants
      {
        playlist_id: ID(30),
        position: 1,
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
        position: 1,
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
        position: 2,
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
    vorlagen: [],
    spielplan: null,
    updates: [],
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
    expect(
      quer.playlists[0]!.folien.map((f) => ['datei' in f ? f.datei : null, f.dauer_ms]),
    ).toEqual([
      [SHA('a'), 8000],
      [SHA('c'), 12_345],
    ]);
    expect(quer.dateien.map((d) => d.sha256)).toEqual([SHA('a'), SHA('c')]);

    const hoch = manifestPruefen(manifestFuer(b.bildschirme[1]!, b));
    expect(hoch.bildschirm.aufloesung).toEqual({ breite: 1080, hoehe: 1920 });
    // rotation only when not 0
    expect(hoch.bildschirm.drehung).toBe(270);
    expect('drehung' in quer.bildschirm).toBe(false);
    expect(hoch.abschaltzeit).toBeNull();
    expect(hoch.playlists[0]!.folien.map((f) => ('datei' in f ? f.datei : null))).toEqual([
      SHA('b'),
    ]);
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

describe('Vorlagen im Manifest', () => {
  const PROD = ID(50);
  const ANDERE = ID(51);
  function mitVorlagen(): Bestand {
    const b = bestand();
    b.vorlagen = [
      {
        playlist_id: ID(30),
        position: 3,
        id: ID(42),
        vorlage: 'fokus',
        dauer_ms: 12_000,
        einstellungen: { produktion: PROD, termine: 3, bild: true, leer: 'zeigen', titel: ' ' },
      },
      {
        playlist_id: ID(30),
        position: 0,
        id: ID(43),
        vorlage: 'heute',
        dauer_ms: 15_000,
        einstellungen: { spielstaette: 'Großes Haus', leer: 'ueberspringen' },
      },
    ];
    const bild = (c: string) => ({ sha256: SHA(c), groesse: 5, mime: 'image/webp' as const });
    b.spielplan = {
      stand: '2027-01-13T08:00:00.000Z',
      produktionen: [
        {
          id: PROD,
          titel: 'Produktion X',
          untertitel: 'Oper',
          sparte: 'Sparte A',
          besetzung: [
            { rolle: 'Partie 1', namen: ['[Name 1]', '[Name 2]'] },
            { rolle: 'Partie 2', namen: ['[Name 3]'] },
            { rolle: 'Chor', namen: ['[Ensemble]'] },
            { rolle: 'Partie 3', namen: ['[Name 3]'] },
          ],
          leitung: [
            { rolle: 'Inszenierung', namen: ['[Name]'] },
            { rolle: 'Bühne', namen: [] },
            { rolle: 'Kostüme', namen: ['[Name]', 7] },
            { rolle: 'Licht', namen: ['[Name]'] },
            { rolle: 'Video', namen: ['[Name]'] },
            { rolle: 'Dramaturgie', namen: ['[Name]'] },
          ],
          bild_quer: bild('d'),
          bild_hoch: bild('e'),
          bildnachweis: '[Name]',
          bild_alt: null,
          reihe: 'Reihe A',
          stoerer: 'Zusatztermin',
        },
        {
          id: ANDERE,
          titel: 'Produktion Y',
          untertitel: null,
          sparte: null,
          besetzung: [],
          leitung: [],
          bild_quer: bild('f'),
          bild_hoch: bild('f'),
          bildnachweis: null,
          bild_alt: null,
          reihe: null,
          stoerer: null,
        },
      ],
      termine: [
        {
          id: '101',
          produktion: PROD,
          beginn: '2027-01-13T18:00:00.000Z',
          ende: null,
          spielstaette: 'Großes Haus',
          kartenstatus: 'Restkarten verfügbar',
          hinweis: null,
          terminart: 'Premiere',
          tag: 0,
        },
        {
          id: '201',
          produktion: ANDERE,
          beginn: '2027-01-14T18:00:00.000Z',
          ende: null,
          spielstaette: null,
          kartenstatus: 'Tickets',
          hinweis: null,
          terminart: 'Vorstellung',
          tag: 1,
        },
        {
          id: '202',
          produktion: ANDERE,
          beginn: '2027-01-15T18:00:00.000Z',
          ende: null,
          spielstaette: null,
          kartenstatus: null,
          hinweis: null,
          terminart: null,
          tag: 2,
        },
      ],
    };
    return b;
  }

  it('lässt Vorlagen weg, deren Funktion im Bereich abgeschaltet ist (0.61.0)', () => {
    const b = mitVorlagen();
    const art = (x: Bestand) =>
      manifestFuer(x.bildschirme[0]!, x).playlists[0]!.folien.map((f) =>
        f.art === 'vorlage' ? f.vorlage : f.art,
      );
    expect(art(b)).toContain('fokus');
    b.funktionen = { [ID(90)]: ['seiten'] };
    expect(art(b)).not.toContain('fokus');
    b.funktionen = { [ID(90)]: ['fokus'] };
    expect(art(b)).toContain('fokus');
  });

  it('automatische Auswahl: nächste Produktionen des Bildschirms nach Kriterien', () => {
    const b = mitVorlagen();
    const v = (e: Record<string, unknown>) => ({
      playlist_id: ID(30),
      position: 5,
      id: ID(44),
      vorlage: 'auswahl' as const,
      dauer_ms: 10_000,
      einstellungen: { anzahl: 5, tage: 30, termine: 60, bild: true, besetzung: true, ...e },
    });
    const wahl = (e: Record<string, unknown>) =>
      auswahlFolien(v(e), b.spielplan).map((f) => (f.vorlage === 'fokus' ? f.produktion : ''));
    expect(wahl({})).toEqual([PROD, ANDERE]);
    expect(wahl({ spielstaetten: ['Großes Haus'] })).toEqual([PROD]);
    expect(wahl({ sparten: ['Sparte A'] })).toEqual([PROD]);
    expect(wahl({ ausschliessen: [PROD] })).toEqual([ANDERE]);
    expect(wahl({ anzahl: 1 })).toEqual([PROD]);
    expect(wahl({ tage: 1 })).toEqual([PROD]);
    // the venues of the selection go to its focus slides (from 0.73.0)
    const [f] = auswahlFolien(v({ spielstaetten: ['Großes Haus'] }), b.spielplan);
    expect(f).toMatchObject({ vorlage: 'fokus', spielstaetten: ['Großes Haus'] });
    expect(auswahlFolien(v({}), null)).toEqual([]);

    // in the manifest: in place of the selection, stable ids, both productions in the snapshot
    b.vorlagen.push(v({}));
    const m = manifestPruefen(manifestFuer(b.bildschirme[0]!, b));
    const folien = m.playlists[0]!.folien;
    expect(
      folien
        .slice(-2)
        .map((f) => (f.art === 'vorlage' && f.vorlage === 'fokus' ? f.produktion : '')),
    ).toEqual([PROD, ANDERE]);
    expect(
      manifestFuer(b.bildschirme[0]!, b)
        .playlists[0]!.folien.slice(-2)
        .map((f) => f.id),
    ).toEqual(folien.slice(-2).map((f) => f.id));
    expect(new Set(folien.map((f) => f.id)).size).toBe(folien.length);
    expect(m.spielplan!.produktionen.map((p) => p.id).sort()).toEqual([PROD, ANDERE].sort());
  });

  describe('Kampagnen', () => {
    const K = ID(70);
    const datei = (c: string, mime: 'image/webp' | 'video/mp4', dauer: number | null = null) => ({
      sha256: SHA(c),
      groesse: 7,
      mime,
      art: mime === 'video/mp4' ? ('video' as const) : ('bild' as const),
      dauer_ms: dauer,
    });
    function mitKampagne(z: Partial<KampagneZeile> = {}): Bestand {
      const b = mitVorlagen();
      b.vorlagen = [];
      b.kampagnen = [
        {
          id: K,
          nummer: 1,
          produktion_id: PROD,
          gruppen: [ID(10)],
          haeufigkeit: 2,
          tageszeit: 'ab16',
          aktiv_ab: '2027-01-14T00:00:00.000Z',
          start: '2027-01-13',
          ende: null,
          rechte_bis: '2027-03-01',
          letzte_vorstellung: '2027-02-10',
          hochformat: 'ausschnitt',
          einblendung: 'termine',
          einblendung_text: null,
          kartenstatus: true,
          quer: datei('7', 'video/mp4', 30_000),
          quer_hoch: datei('8', 'video/mp4', 30_000),
          hoch: null,
          termine: [
            {
              beginn: '2027-01-20T18:00:00.000Z',
              terminart: 'Premiere',
              kartenstatus: 'Restkarten',
            },
          ],
          ...z,
        },
      ];
      return b;
    }

    it('belegt jede n-te Folie der Standard-Playlists, mit Datei je Ausrichtung', () => {
      const b = mitKampagne();
      const quer = manifestPruefen(manifestFuer(b.bildschirme[0]!, b));
      expect(quer.playlists[0]!.folien.map((f) => f.art)).toEqual([
        'bild',
        'kampagne',
        'video',
        'kampagne',
      ]);
      expect(quer.kampagnen).toEqual([
        {
          id: K,
          ab: '2027-01-14T00:00:00.000Z',
          von: '2027-01-13',
          bis: '2027-02-10',
          tageszeit: 'ab16',
          inhalt: { art: 'video', datei: SHA('7') },
          einblendung: { art: 'termine', kartenstatus: true },
          termine: [
            {
              beginn: '2027-01-20T18:00:00.000Z',
              terminart: 'Premiere',
              kartenstatus: 'Restkarten',
            },
          ],
        },
      ]);
      expect(quer.dateien.map((d) => d.sha256)).toContain(SHA('7'));
      const f = quer.playlists[0]!.folien[1]!;
      expect(f.art === 'kampagne' && f.dauer_ms).toBe(30_000);
      // portrait: the cut of the landscape video
      const hoch = manifestPruefen(manifestFuer(b.bildschirme[1]!, b));
      expect(hoch.kampagnen![0]!.inhalt).toEqual({ art: 'video', datei: SHA('8') });
    });

    it('Hochformat: eigene Datei, Fokus-Vorlage oder nicht zeigen', () => {
      const hochVon = (z: Partial<KampagneZeile>) => {
        const b = mitKampagne(z);
        return manifestPruefen(manifestFuer(b.bildschirme[1]!, b));
      };
      expect(
        hochVon({ hochformat: 'datei', hoch: datei('9', 'image/webp') }).kampagnen![0]!.inhalt,
      ).toEqual({ art: 'bild', datei: SHA('9') });
      const fokus = hochVon({ hochformat: 'fokus' });
      expect(fokus.kampagnen![0]!.inhalt.art).toBe('fokus');
      expect(fokus.spielplan!.produktionen.map((p) => p.id)).toContain(PROD);
      const keins = hochVon({ hochformat: 'keins' });
      expect(keins.kampagnen).toBeUndefined();
      expect(keins.playlists[0]!.folien.some((f) => f.art === 'kampagne')).toBe(false);
      // file still converting: left out
      expect(hochVon({ quer_hoch: null }).kampagnen).toBeUndefined();
    });

    it('Bild 10 s, eigener Text, eigenes Ende vor der letzten Vorstellung', () => {
      const b = mitKampagne({
        quer: datei('7', 'image/webp'),
        einblendung: 'text',
        einblendung_text: 'Tickets an der Kasse',
        ende: '2027-01-31',
        haeufigkeit: 5,
      });
      const m = manifestPruefen(manifestFuer(b.bildschirme[0]!, b));
      expect(m.kampagnen![0]).toMatchObject({
        bis: '2027-01-31',
        inhalt: { art: 'bild', datei: SHA('7') },
        einblendung: { art: 'text', text: 'Tickets an der Kasse' },
      });
      // two slides, every 5th: once per round
      expect(m.playlists[0]!.folien.filter((f) => f.art === 'kampagne')).toHaveLength(1);
      expect(m.playlists[0]!.folien.find((f) => f.art === 'kampagne')!.dauer_ms).toBe(10_000);
    });

    it('nicht in Sonder-Playlists, nicht in anderen Gruppen, nicht für ältere Player', () => {
      const b = mitKampagne();
      b.eintraege[0] = { ...b.eintraege[0]!, art: 'sonder', datum: '2027-01-20', tage: null };
      expect(
        manifestFuer(b.bildschirme[0]!, b).playlists[0]!.folien.some((f) => f.art === 'kampagne'),
      ).toBe(false);
      const andere = mitKampagne({ gruppen: [ID(11)] });
      expect(manifestFuer(andere.bildschirme[0]!, andere).kampagnen).toBeUndefined();
      const alt = mitKampagne();
      const m = manifestFuer(
        { ...alt.bildschirme[0]!, player_version: 'infobildschirme-agent/0.37.0' },
        alt,
      );
      expect(m.kampagnen).toBeUndefined();
      expect(m.playlists[0]!.folien.some((f) => f.art === 'kampagne')).toBe(false);
    });

    it('die automatische Auswahl überspringt Produktionen mit Kampagne in der Gruppe', () => {
      const b = mitKampagne();
      b.vorlagen = [
        {
          playlist_id: ID(30),
          position: 5,
          id: ID(44),
          vorlage: 'auswahl',
          dauer_ms: 10_000,
          einstellungen: { anzahl: 5, tage: 30 },
        },
      ];
      const fokus = (m: ReturnType<typeof manifestFuer>) =>
        m.playlists[0]!.folien.flatMap((f) =>
          f.art === 'vorlage' && f.vorlage === 'fokus' ? [f.produktion] : [],
        );
      expect(fokus(manifestFuer(b.bildschirme[0]!, b))).toEqual([ANDERE]);
      const alt = { ...b.bildschirme[0]!, player_version: 'infobildschirme-agent/0.37.0' };
      expect(fokus(manifestFuer(alt, b))).toEqual([PROD, ANDERE]);
    });
  });

  it('Monatsspielplan: Folie mit Dauer je Seite, Sparte, Oberzeile, Preis, Einführung (ab 0.40.0)', () => {
    const b = mitVorlagen();
    b.vorlagen = [
      {
        playlist_id: ID(30),
        position: 3,
        id: ID(45),
        vorlage: 'monat',
        dauer_ms: 15_000,
        einstellungen: { leer: 'ueberspringen' },
      },
    ];
    Object.assign(b.spielplan!.termine[0]!, {
      sparte: 'oper',
      reihe: 'Reihe A',
      preis_min: '7.00',
      preis_max: '122.00',
      einfuehrung: '2027-01-13T17:15:00.000Z',
      einfuehrung_art: 'Einführung',
    });
    Object.assign(b.spielplan!.termine[1]!, {
      sparte: '',
      werbezeile: 'Zusatztermin',
      preis_min: '12.00',
      preis_max: null,
    });
    const m = manifestPruefen(manifestFuer(b.bildschirme[0]!, b));
    expect(m.playlists[0]!.folien.at(-1)).toEqual({
      id: ID(45),
      art: 'vorlage',
      vorlage: 'monat',
      dauer_ms: 15_000,
      leer: 'ueberspringen',
    });
    expect(m.spielplan!.termine[0]).toMatchObject({
      sparte: 'Oper',
      oberzeile: 'Reihe A',
      preis: { min: 7, max: 122 },
      einfuehrung: { beginn: '2027-01-13T17:15:00.000Z', art: 'Einführung' },
    });
    expect(m.spielplan!.termine[1]).toMatchObject({
      sparte: null,
      oberzeile: 'Zusatztermin',
      preis: { min: 12, max: 12 },
      einfuehrung: null,
    });
    // older players: no month slide, no new fields
    const alt = manifestFuer(
      { ...b.bildschirme[0]!, player_version: 'infobildschirme-agent/0.39.0' },
      b,
    );
    expect(alt.playlists[0]!.folien.some((f) => f.art === 'vorlage' && f.vorlage === 'monat')).toBe(
      false,
    );
  });

  it('Hinweise: Folie mit Titel, Text, Symbol und „gilt bis“, erst ab Player 0.76.0', () => {
    const b = mitVorlagen();
    const hinweis = (id: number, einstellungen: Record<string, unknown>) => ({
      playlist_id: ID(30),
      position: 7 + id,
      id: ID(id),
      vorlage: 'hinweis' as const,
      dauer_ms: 10_000,
      einstellungen,
    });
    b.vorlagen = [
      hinweis(46, {
        titel: 'Garderobe',
        text: 'Bitte unten.',
        symbol: 'garderobe',
        bis: '2099-12-31',
      }),
      // damaged settings are left out, never a broken slide
      hinweis(47, { titel: '', text: null, symbol: null, bis: 'morgen' }),
    ];
    const folien = (version: string) =>
      manifestPruefen(
        manifestFuer({ ...b.bildschirme[0]!, player_version: version }, b),
      ).playlists[0]!.folien.filter((f) => f.art === 'vorlage');
    expect(folien('infobildschirme-agent/0.76.0')).toEqual([
      {
        id: ID(46),
        art: 'vorlage',
        vorlage: 'hinweis',
        dauer_ms: 10_000,
        titel: 'Garderobe',
        text: 'Bitte unten.',
        symbol: 'garderobe',
        bis: '2099-12-31',
      },
    ]);
    expect(folien('infobildschirme-agent/0.75.0')).toEqual([]);
    // switched off in the area: left out
    b.funktionen = { [ID(90)]: ['fokus'] };
    expect(folien('infobildschirme-agent/0.76.0')).toEqual([]);
  });

  it('Fußleiste der Playlist, erst ab Player 0.88.0; kaputte Plätze fallen weg', () => {
    const b = mitVorlagen();
    const fuss = (version: string) =>
      manifestPruefen(manifestFuer({ ...b.bildschirme[0]!, player_version: version }, b))
        .playlists[0]!.fuss;
    b.playlists[0]!.fuss_plaetze = ['logo', 'vorstellung', 'uhr'];
    expect(fuss('infobildschirme-agent/0.88.0')).toEqual({
      plaetze: ['logo', 'vorstellung', 'uhr'],
    });
    expect(fuss('infobildschirme-agent/0.87.0')).toBeUndefined();
    b.playlists[0]!.fuss_plaetze = ['leer', 'leer', 'leer'];
    expect(fuss('infobildschirme-agent/0.88.0')).toBeUndefined();
    b.playlists[0]!.fuss_plaetze = ['logo', 'ticker', 'uhr'];
    expect(fuss('infobildschirme-agent/0.88.0')).toBeUndefined();
  });

  it('Texte der Fußleiste erst ab Player 0.89.0; ältere bekommen nur die Plätze', () => {
    const b = mitVorlagen();
    const fuss = (version: string) =>
      manifestPruefen(manifestFuer({ ...b.bildschirme[0]!, player_version: version }, b))
        .playlists[0]!.fuss;
    const texte = [
      { text: 'Garderobe oben', symbol: 'garderobe', wichtig: false, bis: null },
      { text: 'Einlass Seiteneingang', symbol: null, wichtig: true, bis: '2099-12-31' },
      { text: '', symbol: null, wichtig: false, bis: null },
    ];
    Object.assign(b.playlists[0]!, {
      fuss_plaetze: ['logo', 'text', 'uhr'],
      fuss_aufteilung: 'plaetze',
      fuss_texte: texte,
      fuss_takt_s: 15,
      fuss_lauftext: true,
    });
    expect(fuss('infobildschirme-agent/0.89.0')).toEqual({
      plaetze: ['logo', 'text', 'uhr'],
      texte: texte.slice(0, 2),
      takt_s: 15,
      lauftext: true,
    });
    expect(fuss('infobildschirme-agent/0.88.0')).toEqual({ plaetze: ['logo', 'leer', 'uhr'] });
    // the whole strip: older players show the clock
    b.playlists[0]!.fuss_aufteilung = 'ganz';
    expect(fuss('infobildschirme-agent/0.89.0')).toMatchObject({ aufteilung: 'ganz' });
    expect(fuss('infobildschirme-agent/0.88.0')).toEqual({ plaetze: ['leer', 'leer', 'uhr'] });
  });

  describe('versionHinweis', () => {
    const mitMonat = () => {
      const b = mitVorlagen();
      b.vorlagen = [
        ...b.vorlagen,
        {
          playlist_id: ID(30),
          position: 9,
          id: ID(45),
          vorlage: 'monat',
          dauer_ms: 15_000,
          einstellungen: { leer: 'ueberspringen' },
        },
      ];
      return b;
    };
    const mit = (b: Bestand, version: string | null) => ({
      ...b.bildschirme[0]!,
      player_version: version,
    });

    it('nennt ausgelassene Folien und die nötige Version', () => {
      const b = mitMonat();
      expect(versionHinweis(mit(b, 'infobildschirme-agent/0.39.0'), b)).toEqual({
        ab: '0.40.0',
        folien: 1,
        eintraege: 0,
        vereinfacht: false,
        leer: false,
        playlists: { [ID(30)]: 1 },
      });
    });

    it('meldet nichts bei aktuellem Player oder ohne gemeldete Version', () => {
      const b = mitMonat();
      expect(versionHinweis(mit(b, 'infobildschirme-agent/0.41.0'), b)).toBeNull();
      expect(versionHinweis(mit(b, null), b)).toBeNull();
    });

    it('erkennt, wenn nur der Rückfall bleibt', () => {
      const b = mitMonat();
      b.folien = [];
      b.vorlagen = b.vorlagen.filter((v) => v.vorlage === 'monat');
      expect(versionHinweis(mit(b, 'infobildschirme-agent/0.39.0'), b)).toMatchObject({
        ab: '0.40.0',
        folien: 1,
        leer: true,
      });
    });
  });

  it('reiht Vorlagen nach Position ein und baut den Schnappschuss je Bildschirm', () => {
    const b = mitVorlagen();
    const m = manifestPruefen(manifestFuer(b.bildschirme[0]!, b));
    expect(m.playlists[0]!.folien.map((f) => f.id)).toEqual([ID(43), ID(40), ID(41), ID(42)]);
    expect(m.playlists[0]!.folien[0]).toEqual({
      id: ID(43),
      art: 'vorlage',
      vorlage: 'heute',
      dauer_ms: 15_000,
      spielstaette: 'Großes Haus',
      leer: 'ueberspringen',
    });
    expect(m.playlists[0]!.folien[3]).toMatchObject({
      produktion: PROD,
      titel: null,
      leer: 'zeigen',
    });
    const sp = m.spielplan!;
    // only performances the slides show: „Heute“ in its venue, the focus production (0.73.0)
    expect(sp.termine.map((t) => t.id)).toEqual(['101']);
    expect(sp.termine.map((t) => [t.kartenstatus, t.hinweis])).toEqual([
      ['Restkarten', 'Premiere'],
    ]);
    // image only for the "Fokus" production, cut for landscape
    const x = sp.produktionen.find((p) => p.id === PROD)!;
    expect(x.bild).toEqual({ datei: SHA('d'), nachweis: '[Name]', alt: null });
    expect(x.leitung.map((l) => l.rolle)).toEqual(['Inszenierung', 'Kostüme', 'Licht', 'Video']);
    expect(x.leitung[1]!.namen).toEqual(['[Name]']);
    expect(sp.produktionen.map((p) => p.id)).toEqual([PROD]);
    expect(m.dateien.map((d) => d.sha256)).toContain(SHA('d'));
    expect(m.dateien.map((d) => d.sha256)).not.toContain(SHA('f'));
  });

  it('Hochformat bekommt den hohen Ausschnitt, die Termine hängen an den Folien', () => {
    const b = mitVorlagen();
    const m = manifestPruefen(manifestFuer(b.bildschirme[1]!, b));
    expect(m.spielplan!.termine.map((t) => t.id)).toEqual(['101']);
    expect(m.spielplan!.produktionen.map((p) => [p.id, p.bild?.datei])).toEqual([[PROD, SHA('e')]]);
  });

  it('ohne Vorlagen kein Spielplan (ältere Player kennen das Feld nicht)', () => {
    const b = mitVorlagen();
    b.vorlagen = [];
    expect(manifestFuer(b.bildschirme[0]!, b).spielplan).toBeUndefined();
    b.playlists[0]!.ausrichtung = 'hoch';
    b.vorlagen = mitVorlagen().vorlagen;
    expect(manifestFuer(b.bildschirme[0]!, b).spielplan).toBeUndefined();
  });

  it('neue Fokus-Vorlage (ab 0.28.0): Darstellung, Sparte, Besetzung, Schriften', () => {
    const b = mitVorlagen();
    const schrift = { sha256: SHA('9'), groesse: 1234, mime: 'font/woff2' as const };
    b.darstellung = {
      farben: ['#123456'],
      kopf: [{ sparte: null, links: 'Wort A', rechts: 'Wort B' }],
      fuss: 'www.example.com',
      schriften: { titel: schrift, text: null },
    };
    b.bildschirme[0]!.player_version = 'infobildschirme-agent/0.28.0';
    const m = manifestPruefen(manifestFuer(b.bildschirme[0]!, b));
    expect(m.darstellung).toEqual({
      farben: ['#123456'],
      kopf: [{ sparte: null, links: 'Wort A', rechts: 'Wort B' }],
      fuss: 'www.example.com',
      schriften: { titel: SHA('9'), text: null },
    });
    expect(m.dateien).toContainEqual(schrift);
    const x = m.spielplan!.produktionen.find((p) => p.id === PROD)!;
    expect(x.sparte).toBe('Sparte A');
    expect(x.besetzung).toBe('Mit [Name 1] / [Name 2], [Name 3], [Ensemble]');
    expect(m.playlists[0]!.folien[3]).toMatchObject({ termine: 3, besetzung: true });
    // Series and „Störer“ only from 0.33.0
    expect('reihe' in x || 'stoerer' in x).toBe(false);
    b.bildschirme[0]!.player_version = 'infobildschirme-agent/0.33.0';
    const neu = manifestPruefen(manifestFuer(b.bildschirme[0]!, b));
    expect(neu.spielplan!.produktionen.find((p) => p.id === PROD)).toMatchObject({
      reihe: 'Reihe A',
      stoerer: 'Zusatztermin',
    });
  });

  it('Layout: immer Vollbild (Zonen je Gruppe entfallen ab 0.53.0)', () => {
    const b = bestand();
    for (const v of ['0.46.0', '0.47.0', '0.52.0', '0.53.0']) {
      const m = manifestPruefen(
        manifestFuer({ ...b.bildschirme[0]!, player_version: `infobildschirme-agent/${v}` }, b),
      );
      expect(m.layout).toEqual({ art: 'vollbild', zonen: [{ id: 'haupt' }] });
    }
  });

  it('QR-Code zur Web-Adresse nur ab 0.45.0 und nur mit Adresse', () => {
    const b = mitVorlagen();
    b.darstellung = {
      farben: ['#123456'],
      kopf: [],
      fuss: 'www.example.com',
      qr: true,
      schriften: { titel: null, text: null },
    };
    const mit = (v: string) =>
      manifestPruefen(manifestFuer({ ...b.bildschirme[0]!, player_version: v }, b)).darstellung!;
    expect(mit('infobildschirme-agent/0.45.0').qr).toBe(true);
    expect('qr' in mit('infobildschirme-agent/0.44.0')).toBe(false);
    b.darstellung.fuss = null;
    expect('qr' in mit('infobildschirme-agent/0.45.0')).toBe(false);
  });

  it('Logo der Verwaltung ab 0.51.0, auch ohne Vorlagen (Ersatzbild)', () => {
    const LOGO = '0a'.repeat(32);
    const b = bestand();
    b.darstellung = {
      farben: ['#123456'],
      kopf: [],
      fuss: null,
      schriften: { titel: null, text: null },
      logo: { sha256: LOGO, groesse: 512, mime: 'image/webp' },
    };
    const mit = (v: string) =>
      manifestPruefen(manifestFuer({ ...b.bildschirme[0]!, player_version: v }, b));
    const neu = mit('infobildschirme-agent/0.51.0');
    expect(neu.darstellung?.logo).toBe(LOGO);
    expect(neu.dateien).toContainEqual({ sha256: LOGO, groesse: 512, mime: 'image/webp' });
    // older players: no unknown field, and without templates no look at all
    expect(mit('infobildschirme-agent/0.50.0').darstellung).toBeUndefined();
    const v = mitVorlagen();
    v.darstellung = b.darstellung;
    const alt = manifestPruefen(
      manifestFuer({ ...v.bildschirme[0]!, player_version: 'infobildschirme-agent/0.50.0' }, v),
    );
    expect('logo' in alt.darstellung!).toBe(false);
    expect(alt.dateien.some((d) => d.sha256 === LOGO)).toBe(false);
    // without a logo nothing changes for screens without templates
    b.darstellung.logo = null;
    expect(mit('infobildschirme-agent/0.51.0').darstellung).toBeUndefined();
  });

  it('ältere Player: keine Darstellung, höchstens 5 Termine, ohne Besetzung', () => {
    const b = mitVorlagen();
    b.vorlagen[0]!.einstellungen.termine = 60;
    b.darstellung = { farben: [], kopf: [], fuss: null, schriften: { titel: null, text: null } };
    b.bildschirme[0]!.player_version = 'infobildschirme-agent/0.27.0';
    const m = manifestPruefen(manifestFuer(b.bildschirme[0]!, b));
    expect(m.darstellung).toBeUndefined();
    const f = m.playlists[0]!.folien[3]!;
    expect(f).toMatchObject({ termine: 5 });
    expect('besetzung' in f).toBe(false);
    const x = m.spielplan!.produktionen.find((p) => p.id === PROD)!;
    expect('sparte' in x || 'besetzung' in x).toBe(false);
  });

  it('ohne eigene Farben die Farbe aus den Tokens', () => {
    const b = mitVorlagen();
    b.bildschirme[0]!.player_version = 'infobildschirme-agent/0.28.0';
    const m = manifestPruefen(manifestFuer(b.bildschirme[0]!, b));
    expect(m.darstellung!.farben).toEqual(['#2f5bd3']);
  });

  it('eine Produktion, die nicht mehr in der API ist, fehlt im Schnappschuss', () => {
    const b = mitVorlagen();
    b.spielplan!.produktionen = b.spielplan!.produktionen.filter((p) => p.id !== PROD);
    b.spielplan!.termine = b.spielplan!.termine.filter((t) => t.produktion !== PROD);
    b.vorlagen.push({
      playlist_id: ID(30),
      position: 4,
      id: ID(45),
      vorlage: 'monat',
      dauer_ms: 12_000,
      einstellungen: { leer: 'ueberspringen' },
    });
    const m = manifestPruefen(manifestFuer(b.bildschirme[0]!, b));
    expect(m.spielplan!.produktionen.map((p) => p.id)).toEqual([ANDERE]);
    expect(m.playlists[0]!.folien.some((f) => f.art === 'vorlage' && f.vorlage === 'fokus')).toBe(
      true,
    );
  });
});

describe('Kartenstatus und Hinweis', () => {
  it('zeigt nur „Ausverkauft“ und „Restkarten“', () => {
    expect(kartenstatus('AUSVERKAUFT')).toBe('Ausverkauft');
    expect(kartenstatus('Restkarten')).toBe('Restkarten');
    expect(kartenstatus('Tickets')).toBeNull();
    expect(kartenstatus(null)).toBeNull();
  });

  it('nimmt den Hinweis der API, sonst die Terminart außer „Vorstellung“', () => {
    expect(terminHinweis('Zum letzten Mal', 'Premiere')).toBe('Zum letzten Mal');
    expect(terminHinweis(null, 'Premiere')).toBe('Premiere');
    expect(terminHinweis(null, 'Vorstellung')).toBeNull();
    expect(terminHinweis(null, null)).toBeNull();
  });
});

describe('Manifest je Player-Version', () => {
  it('liest die Fähigkeiten aus der gemeldeten Version', () => {
    const k = (v: string | null) => faehigkeiten(v);
    const f = (
      vorlagen: boolean,
      drehung: boolean,
      update: boolean,
      notfall: boolean,
      eintragsarten: boolean,
      ausnahmen = eintragsarten,
      darstellung = ausnahmen,
      reihe = darstellung,
      kampagnen = reihe,
      monat = kampagnen,
      qr = monat,
      logo = qr,
      seiten = logo,
      wegweiser = seiten,
      mitnutzung = wegweiser,
      spielstaetten = mitnutzung,
      hinweise = spielstaetten,
      ausrichtung = hinweise,
      fussleisten = ausrichtung,
      fusstexte = fussleisten,
    ) => ({
      vorlagen,
      drehung,
      update,
      notfall,
      eintragsarten,
      ausnahmen,
      darstellung,
      reihe,
      kampagnen,
      monat,
      qr,
      logo,
      seiten,
      wegweiser,
      mitnutzung,
      spielstaetten,
      hinweise,
      ausrichtung,
      fussleisten,
      fusstexte,
    });
    expect(k(null)).toEqual(f(false, false, false, false, false));
    expect(k('infobildschirme-agent/0.6.0')).toEqual(f(false, false, false, false, false));
    expect(k('infobildschirme-agent/0.7.1')).toEqual(f(true, false, false, false, false));
    expect(k('infobildschirme-agent/0.8.0')).toEqual(f(true, true, false, false, false));
    expect(k('infobildschirme-agent/0.11.1')).toEqual(f(true, true, false, false, false));
    expect(k('infobildschirme-agent/0.12.0')).toEqual(f(true, true, true, false, false));
    expect(k('infobildschirme-agent/0.20.0')).toEqual(f(true, true, true, true, false));
    expect(k('infobildschirme-agent/0.21.0')).toEqual(f(true, true, true, true, true, false));
    expect(k('infobildschirme-agent/0.27.0')).toEqual(f(true, true, true, true, true, true, false));
    expect(k('infobildschirme-agent/0.28.0')).toEqual(
      f(true, true, true, true, true, true, true, false),
    );
    expect(k('infobildschirme-agent/0.33.0')).toEqual(
      f(true, true, true, true, true, true, true, true, false),
    );
    expect(k('infobildschirme-agent/0.38.0')).toEqual(
      f(true, true, true, true, true, true, true, true, true, false),
    );
    expect(k('infobildschirme-agent/0.40.0')).toEqual(
      f(true, true, true, true, true, true, true, true, true, true, false),
    );
    expect(k('infobildschirme-agent/0.45.0')).toEqual(
      f(true, true, true, true, true, true, true, true, true, true, true, false),
    );
    expect(k('infobildschirme-agent/0.51.0')).toEqual(
      f(true, true, true, true, true, true, true, true, true, true, true, true, false),
    );
    expect(k('infobildschirme-agent/0.54.0')).toEqual(
      f(true, true, true, true, true, true, true, true, true, true, true, true, true, false),
    );
    expect(k('infobildschirme-agent/0.57.0')).toEqual(
      f(true, true, true, true, true, true, true, true, true, true, true, true, true, true, false),
    );
    expect(k('infobildschirme-agent/0.61.0')).toEqual(
      f(
        true,
        true,
        true,
        true,
        true,
        true,
        true,
        true,
        true,
        true,
        true,
        true,
        true,
        true,
        true,
        false,
      ),
    );
    expect(k('infobildschirme-agent/0.73.0')).toEqual(
      f(
        true,
        true,
        true,
        true,
        true,
        true,
        true,
        true,
        true,
        true,
        true,
        true,
        true,
        true,
        true,
        true,
        false,
      ),
    );
    expect(k('infobildschirme-agent/0.76.0')).toEqual({
      ...f(true, true, true, true, true),
      ausrichtung: false,
      fussleisten: false,
      fusstexte: false,
    });
    expect(k('infobildschirme-agent/0.86.0')).toEqual({
      ...f(true, true, true, true, true),
      fussleisten: false,
      fusstexte: false,
    });
    expect(k('infobildschirme-agent/0.88.0')).toEqual({
      ...f(true, true, true, true, true),
      fusstexte: false,
    });
    expect(k('infobildschirme-agent/0.89.0')).toEqual(f(true, true, true, true, true));
    expect(k('infobildschirme-agent/1.0.0')).toEqual(f(true, true, true, true, true));
    expect(k('infobildschirme-agent/dev')).toEqual(f(true, true, true, true, true));
  });

  it('Ausnahmen: des Bereichs und der eigenen Gruppe, nur für Player ab 0.22.0', () => {
    const b = bestand();
    const a = (id: number, teil: Partial<AusnahmeZeile> = {}): AusnahmeZeile => ({
      id: ID(id),
      bereich_id: ID(90),
      gruppe_id: null,
      von: '2027-12-24',
      bis: '2027-12-26',
      wirkung: 'aus',
      ...teil,
    });
    b.ausnahmen = [
      a(70),
      a(71, { gruppe_id: ID(10), wirkung: 'wochenplan' }),
      a(72, { gruppe_id: ID(11) }),
      a(73, { bereich_id: ID(91) }),
    ];
    const s = b.bildschirme[0]!;
    expect(ausnahmenFuer(s, b.ausnahmen).map((x) => [x.id, x.gruppe])).toEqual([
      [ID(70), false],
      [ID(71), true],
    ]);
    const m = manifestPruefen(manifestFuer(s, b));
    expect(m.ausnahmen?.map((x) => x.wirkung)).toEqual(['aus', 'wochenplan']);
    s.player_version = 'infobildschirme-agent/0.21.0';
    expect(manifestFuer(s, b).ausnahmen).toBeUndefined();
    s.player_version = 'infobildschirme-agent/dev';
    b.ausnahmen = [];
    expect(manifestFuer(s, b)).not.toHaveProperty('ausnahmen');
  });

  it('Eintragsarten: Sonder, aus dem Spielplan, Verlängerung – nur für Player ab 0.21.0', () => {
    const b = bestand();
    const basis = b.eintraege[0]!;
    b.eintraege.push(
      {
        ...basis,
        id: ID(21),
        modus: 'spielplan',
        tage: [5, 6],
        von: null,
        bis: null,
        spielstaetten: ['Spielstätte B'],
      },
      {
        ...basis,
        id: ID(22),
        art: 'sonder',
        tage: null,
        datum: '2027-01-15',
        von: '18:00',
        bis: '24:00',
      },
    );
    b.vorstellungen = [
      {
        beginn: '2027-01-15T18:30:00.000Z',
        ende: '2027-01-15T21:30:00.000Z',
        spielstaette: 'Spielstätte A',
      },
      {
        beginn: '2027-01-15T18:30:00.000Z',
        ende: '2027-01-15T21:30:00.000Z',
        spielstaette: 'Spielstätte B',
      },
      {
        beginn: '2027-01-16T18:30:00.000Z',
        ende: '2027-01-16T21:30:00.000Z',
        spielstaette: 'Spielstätte C',
      },
    ];
    const foyer = b.bildschirme[0]!;
    foyer.abschalt_verlaengern = true;
    foyer.einlass_minuten = 45;
    const m = manifestPruefen(manifestFuer(foyer, b));
    expect(m.zeitplan.map((e) => [e.id, e.art, 'modus' in e ? e.modus : null])).toEqual([
      [ID(20), 'standard', 'fest'],
      [ID(21), 'standard', 'spielplan'],
      [ID(22), 'sonder', null],
    ]);
    expect(m.zeitplan[1]).not.toHaveProperty('von');
    expect(m.zeitplan[2]).toMatchObject({ datum: '2027-01-15', von: '18:00', bis: '24:00' });
    expect(m.abschaltzeit).toMatchObject({ verlaengern: true });
    // Only the venues of the entry and the shutdown time, each with its venue (from 0.73.0).
    expect(m.vorstellungen).toEqual([
      {
        beginn: '2027-01-15T18:30:00.000Z',
        ende: '2027-01-15T21:30:00.000Z',
        spielstaette: 'Spielstätte A',
      },
      {
        beginn: '2027-01-15T18:30:00.000Z',
        ende: '2027-01-15T21:30:00.000Z',
        spielstaette: 'Spielstätte B',
      },
    ]);
    expect(m.abschaltzeit).toMatchObject({ spielstaetten: ['Spielstätte A'] });
    expect(m.zeitplan[1]).toMatchObject({ spielstaetten: ['Spielstätte B'] });
    expect(m.einlass_minuten).toBe(45);

    foyer.player_version = 'infobildschirme-agent/0.20.0';
    const alt = manifestPruefen(manifestFuer(foyer, b));
    expect(alt.zeitplan.map((e) => e.id)).toEqual([ID(20)]);
    expect(alt.abschaltzeit).not.toHaveProperty('verlaengern');
    expect(alt.vorstellungen).toBeUndefined();
    expect(alt.einlass_minuten).toBeUndefined();
  });

  it('ohne Spielplan-Eintrag und Verlängerung keine Vorstellungen im Manifest', () => {
    const b = bestand();
    b.vorstellungen = [
      {
        beginn: '2027-01-15T18:30:00.000Z',
        ende: '2027-01-15T21:30:00.000Z',
        spielstaette: 'Spielstätte A',
      },
    ];
    const m = manifestPruefen(manifestFuer(b.bildschirme[0]!, b));
    expect(m.vorstellungen).toBeUndefined();
    expect(m.abschaltzeit).not.toHaveProperty('verlaengern');
  });

  it('Notfall: der neueste passende, nur für Player, die ihn kennen', () => {
    const b = bestand();
    const n = (id: number, ziel: 'bereich' | 'standort' | 'gruppe', min: number, extra = {}) => ({
      id: ID(id),
      bereich_id: ID(90),
      ziel_art: ziel,
      standort_id: null,
      gruppe_id: null,
      text: `Notfall ${id}`,
      ausgeloest_am: new Date(Date.UTC(2027, 0, 13, 10, min)),
      ...extra,
    });
    b.notfaelle = [
      n(60, 'standort', 0, { standort_id: ID(81) }),
      n(61, 'gruppe', 5, { gruppe_id: ID(10) }),
      n(62, 'bereich', 1, { bereich_id: ID(91) }),
    ];
    const [foyer, stele] = b.bildschirme as [(typeof b.bildschirme)[0], (typeof b.bildschirme)[0]];
    expect(notfallFuer(foyer, b.notfaelle)?.id).toBe(ID(61));
    b.notfaelle = b.notfaelle.filter((x) => x.id !== ID(61));
    expect(notfallFuer(foyer, b.notfaelle)).toBeNull();
    expect(notfallFuer(stele, b.notfaelle)?.id).toBe(ID(60));
    const m = manifestPruefen(manifestFuer(stele, b));
    expect(m.notfall).toEqual({
      id: ID(60),
      text: 'Notfall 60',
      seit: '2027-01-13T10:00:00.000Z',
    });
    stele.player_version = 'infobildschirme-agent/0.19.3';
    expect(manifestFuer(stele, b).notfall).toBeUndefined();
  });

  it('nennt das Update des Rings, nur für Player, die Updates kennen', () => {
    const b = bestand();
    const umschlag = (version: string) => ({
      version: 'a'.repeat(32),
      erstellt_am: '2026-12-09T10:00:00.000Z',
      inhalt: JSON.stringify({ art: 'infobildschirme-update', version }),
      signatur: 'c2ln',
      zertifikat: '-----BEGIN CERTIFICATE-----\nx\n-----END CERTIFICATE-----\n',
    });
    b.updates = [
      { version: '0.12.0', ring: 2, umschlag: umschlag('0.12.0') },
      { version: '0.13.0', ring: 0, umschlag: umschlag('0.13.0') },
    ];
    const s = b.bildschirme[0]!;
    s.player_version = 'infobildschirme-agent/0.12.0';
    expect(manifestPruefen(manifestFuer(s, b)).update?.inhalt).toContain('0.12.0');
    s.update_ring = 0;
    expect(manifestPruefen(manifestFuer(s, b)).update?.inhalt).toContain('0.13.0');
    s.player_version = 'infobildschirme-agent/0.11.1';
    expect(manifestPruefen(manifestFuer(s, b)).update).toBeUndefined();
    s.player_version = 'infobildschirme-agent/0.12.0';
    b.updates = [];
    expect(manifestPruefen(manifestFuer(s, b)).update).toBeUndefined();
  });

  it('ältere Player bekommen weder Vorlagen noch Drehung', () => {
    const b = bestand();
    b.vorlagen = [
      {
        playlist_id: ID(30),
        position: 5,
        id: ID(45),
        vorlage: 'heute',
        dauer_ms: 10_000,
        einstellungen: {},
      },
    ];
    b.spielplan = { stand: null, produktionen: [], termine: [] };
    const hoch = b.bildschirme[1]!;
    hoch.player_version = 'infobildschirme-agent/0.6.0';
    const alt = manifestPruefen(manifestFuer(hoch, b));
    expect('drehung' in alt.bildschirm).toBe(false);
    expect(alt.playlists[0]!.folien.some((f) => f.art === 'vorlage')).toBe(false);
    expect(alt.spielplan).toBeUndefined();

    hoch.player_version = 'infobildschirme-agent/0.7.0';
    const mittel = manifestPruefen(manifestFuer(hoch, b));
    expect('drehung' in mittel.bildschirm).toBe(false);
    expect(mittel.spielplan).toBeDefined();

    hoch.player_version = 'infobildschirme-agent/0.11.1';
    expect(manifestPruefen(manifestFuer(hoch, b)).bildschirm.drehung).toBe(270);
  });
});

describe('Seiten im Manifest', () => {
  function mitSeiten(): Bestand {
    const b = bestand();
    b.seiten = {
      seiten: [
        {
          playlist_id: ID(30),
          position: 0,
          id: ID(60),
          raster: 'halb',
          // image left, text right
          zonen: [
            { art: 'medium', medium: ID(70) },
            { art: 'text', oberzeile: null, titel: 'Hinweis', text: null, hinweis: null },
          ],
          dauer_ms: 9000,
        },
        {
          playlist_id: ID(30),
          position: 3,
          id: ID(61),
          raster: 'vollbild',
          zonen: [{ art: 'baustein', baustein: 'heute', spielstaette: null, leer: 'hinweis' }],
          dauer_ms: 15_000,
        },
      ],
      medien: [
        {
          medium_id: ID(70),
          art: 'bild',
          variante: 'hoch',
          sha256: SHA('d'),
          mime: 'image/webp',
          groesse: '7',
          dauer_ms: null,
        },
        {
          medium_id: ID(70),
          art: 'bild',
          variante: 'quer',
          sha256: SHA('e'),
          mime: 'image/webp',
          groesse: '7',
          dauer_ms: null,
        },
      ],
      premieren: [],
    };
    b.spielplan = { termine: [], produktionen: [] } as never;
    return b;
  }

  it('reiht Seiten nach Position ein und nimmt die Fassung passend zur Zone', () => {
    const b = mitSeiten();
    const quer = manifestPruefen(manifestFuer(b.bildschirme[0]!, b));
    const folien = quer.playlists[0]!.folien;
    expect(folien.map((f) => f.art)).toEqual(['seite', 'bild', 'video', 'seite']);
    // half of a landscape screen is upright: portrait version
    expect(folien[0]).toMatchObject({
      art: 'seite',
      raster: 'halb',
      dauer_ms: 9000,
      zonen: [
        { art: 'medium', medium: 'bild', datei: SHA('d') },
        { art: 'text', titel: 'Hinweis' },
      ],
    });
    expect(quer.dateien.map((d) => d.sha256)).toContain(SHA('d'));
    expect(quer.dateien.map((d) => d.sha256)).not.toContain(SHA('e'));
    // on a portrait screen the half is wide
    const hoch = manifestPruefen(manifestFuer(b.bildschirme[1]!, b));
    expect(hoch.playlists[0]!.folien[0]).toMatchObject({
      zonen: [{ art: 'medium', datei: SHA('e') }, { art: 'text' }],
    });
  });

  it('ältere Player bekommen eine reine Heute-Seite als Vorlage, sonst nichts', () => {
    const b = mitSeiten();
    b.bildschirme[0]!.player_version = 'infobildschirme-agent/0.53.0';
    const m = manifestPruefen(manifestFuer(b.bildschirme[0]!, b));
    expect(m.playlists[0]!.folien.map((f) => (f.art === 'vorlage' ? f.vorlage : f.art))).toEqual([
      'bild',
      'video',
      'heute',
    ]);
    expect(m.playlists[0]!.folien[2]).toMatchObject({
      id: ID(61),
      dauer_ms: 15_000,
      leer: 'hinweis',
    });
  });

  it('eine Seite mit fehlendem Medium fällt weg', () => {
    const b = mitSeiten();
    b.seiten!.medien = [];
    const m = manifestPruefen(manifestFuer(b.bildschirme[0]!, b));
    expect(m.playlists[0]!.folien.map((f) => f.art)).toEqual(['bild', 'video', 'seite']);
  });
});
