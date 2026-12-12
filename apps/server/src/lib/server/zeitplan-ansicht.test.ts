import { tagesVerlauf, nachDatum } from '@infobildschirme/schedule';
import { describe, expect, it } from 'vitest';
import type { EintragZeile } from './inhalte.ts';
import {
  ENTWURF_ID,
  jetztDanach,
  mitEntwurf,
  pruefen,
  woche,
  wochenStart,
  zeitpunkt,
  zeitreise,
  type GruppenPlan,
  type PlaylistInfo,
} from './zeitplan-ansicht.ts';

const eintrag = (teil: Partial<EintragZeile> = {}): EintragZeile => ({
  id: 'e1',
  gruppe_id: 'g',
  playlist_id: 'p1',
  playlist: 'Foyer',
  art: 'fest',
  tage: [1, 2, 3, 4, 5, 6, 7],
  von: '07:00',
  bis: '22:00',
  datum: null,
  gueltig_ab: null,
  gueltig_bis: null,
  spielstaetten: [],
  ...teil,
});

const playlist = (teil: Partial<PlaylistInfo> = {}): PlaylistInfo => ({
  id: 'p1',
  name: 'Foyer',
  ausrichtung: 'beides',
  folien: 3,
  ohne_hoch: 0,
  ohne_quer: 0,
  ...teil,
});

function gp(eintraege: EintragZeile[], teil: Partial<GruppenPlan> = {}): GruppenPlan {
  const g: GruppenPlan = {
    gruppe: {
      id: 'g',
      name: 'Foyer',
      bereich_id: 'b',
      bereich: 'Öffentlich',
      abschalt_spielstaetten: [],
      einlass_minuten: 60,
    },
    plan: {
      zeitzone: 'Europe/Berlin',
      abschaltzeit: { aus_ab: '23:00', an_um: '06:00', wochenende: false },
      eintraege: [],
    },
    eintraege,
    playlists: new Map([['p1', playlist()]]),
    ausnahmen: new Map(),
    bildschirme: [{ kuerzel: 'S-01', name: 'Stele', ausrichtung: 'hoch' }],
    vorlagen: [],
    ...teil,
  };
  g.plan.eintraege = eintraege.map((e) =>
    e.art === 'sonder'
      ? {
          id: e.id,
          art: 'sonder',
          playlist_id: e.playlist_id,
          datum: e.datum!,
          von: e.von!,
          bis: e.bis!,
        }
      : e.art === 'spielplan'
        ? {
            id: e.id,
            art: 'standard',
            modus: 'spielplan',
            playlist_id: e.playlist_id,
            tage: e.tage as never,
            gueltig_ab: null,
            gueltig_bis: null,
          }
        : {
            id: e.id,
            art: 'standard',
            modus: 'fest',
            playlist_id: e.playlist_id,
            tage: e.tage as never,
            von: e.von!,
            bis: e.bis!,
            gueltig_ab: e.gueltig_ab,
            gueltig_bis: e.gueltig_bis,
          },
  );
  return g;
}

const tage = (g: GruppenPlan, von = '2027-01-11', anzahl = 7) =>
  Array.from({ length: anzahl }, (_, i) => tagesVerlauf(g.plan, nachDatum(von, i)));

describe('Wochenansicht', () => {
  it('beginnt am Montag und zeigt Ergebnis und Ebenen je Tag', () => {
    expect(wochenStart('2027-01-13')).toBe('2027-01-11');
    expect(wochenStart('2027-01-17')).toBe('2027-01-11');
    expect(wochenStart('2027-01-11')).toBe('2027-01-11');
    const w = woche(gp([eintrag()]), '2027-01-11');
    expect(w).toHaveLength(7);
    expect(w[0]!.text).toBe('Mo, 11.1.');
    expect(w[0]!.balken.map((s) => `${s.vonZeit}-${s.bisZeit} ${s.text}`)).toEqual([
      '00:00-06:00 Aus',
      '06:00-07:00 Rückfall',
      '07:00-22:00 „Foyer“',
      '22:00-23:00 Rückfall',
      '23:00-24:00 Aus',
    ]);
    expect(w[0]!.spuren.find((s) => s.ebene === 'fest')!.stuecke).toHaveLength(1);
    expect(w[0]!.spuren.find((s) => s.ebene === 'sonder')!.stuecke).toHaveLength(0);
  });
});

describe('Prüfung', () => {
  it('fasst Lücken über gleiche Tage zusammen', () => {
    const h = pruefen(gp([eintrag()]), tage(gp([eintrag()])));
    expect(h.filter((x) => x.art === 'luecke').map((x) => x.text)).toEqual([
      'Jeden Tag 06:00–07:00, 22:00–23:00 Uhr nur Rückfall (Logo, Uhr, Datum).',
    ]);
    expect(pruefen(gp([]), tage(gp([])))[0]).toMatchObject({ art: 'keine', schwere: 'warnung' });
  });

  it('meldet leere und unpassende Playlists mit den Bildschirmen', () => {
    const leer = gp([eintrag()], { playlists: new Map([['p1', playlist({ folien: 0 })]]) });
    expect(pruefen(leer, tage(leer)).some((x) => /keine Folien/.test(x.text))).toBe(true);
    const quer = gp([eintrag()], {
      playlists: new Map([['p1', playlist({ ausrichtung: 'quer' })]]),
    });
    expect(pruefen(quer, tage(quer)).map((x) => x.text)).toContain(
      '„Foyer“ ist nicht für das Hochformat gedacht. Auf Stele (S-01) bleibt sie leer.',
    );
    const fehlen = gp([eintrag()], { playlists: new Map([['p1', playlist({ ohne_hoch: 2 })]]) });
    expect(pruefen(fehlen, tage(fehlen)).map((x) => x.text)).toContain(
      '2 Folien von „Foyer“ haben keine Fassung im Hochformat. Auf Stele (S-01) werden sie übersprungen.',
    );
  });

  it('meldet Spielplan-Einträge ohne Vorstellungen und Einträge, die nie greifen', () => {
    const sp = eintrag({ id: 'e2', art: 'spielplan', von: null, bis: null });
    const ohne = gp([eintrag(), sp]);
    expect(pruefen(ohne, tage(ohne)).find((x) => x.art === 'spielplan')!.text).toMatch(
      /nennt keine Spielstätte/,
    );
    const mitGruppe = gp([eintrag(), { ...sp, spielstaetten: ['Spielstätte A'] }]);
    expect(pruefen(mitGruppe, tage(mitGruppe)).find((x) => x.art === 'spielplan')!.text).toMatch(
      /keine passende Vorstellung/,
    );
    // Completely in the shutdown time
    const nacht = gp([eintrag({ von: '23:30', bis: '05:00' })]);
    expect(pruefen(nacht, tage(nacht)).find((x) => x.art === 'nie')!.text).toBe(
      '„Foyer“ (täglich 23:30–05:00 Uhr) greift nie – verdeckt von: Abschaltzeit.',
    );
    // Valid only after the window
    const spaeter = gp([eintrag({ gueltig_ab: '2030-01-01' })]);
    expect(pruefen(spaeter, tage(spaeter)).find((x) => x.art === 'nie')!.text).toMatch(
      /gilt in den nächsten 8 Wochen an keinem Tag/,
    );
  });
});

describe('Zeitreise', () => {
  it('nennt, was läuft, und was jede Ebene sagt', () => {
    expect(zeitpunkt('2027-01-13', '19:30').toISOString()).toBe('2027-01-13T18:30:00.000Z');
    expect(zeitpunkt('2027-07-14', '19:30').toISOString()).toBe('2027-07-14T17:30:00.000Z');
    const g = gp([eintrag()]);
    const r = zeitreise(g, '2027-01-13', '19:30');
    expect(r).toMatchObject({ ebene: 'fest', text: '„Foyer“', playlist_id: 'p1' });
    const nacht = zeitreise(g, '2027-01-13', '23:30');
    expect(nacht).toMatchObject({ ebene: 'abschaltzeit', text: 'Aus', playlist_id: null });
    expect(nacht.spuren.find((s) => s.ebene === 'abschaltzeit')!.text).toBe('Aus');
  });
});

describe('Vorschau', () => {
  it('findet die gebaute Player-Oberfläche nur, wenn index.html da ist', async () => {
    const { playerWebPfad } = await import('./vorschau.ts');
    expect(playerWebPfad({ PLAYER_WEB_PFAD: '/gibt/es/nicht' })).toBeNull();
  });
});

describe('Vorschau und Jetzt/Danach (0.64.0)', () => {
  it('ein neuer Eintrag erscheint gestrichelt, ein geänderter ersetzt den alten', () => {
    const g = gp([eintrag()]);
    const neu = mitEntwurf(
      g,
      eintrag({ id: ENTWURF_ID, playlist: 'Abend', tage: [6], von: '22:00', bis: '23:00' }),
    );
    const sa = woche(neu, '2027-01-11', ENTWURF_ID)[5]!;
    expect(sa.balken.filter((b) => b.entwurf).map((b) => [b.vonZeit, b.text])).toEqual([
      ['22:00', '„Abend“'],
    ]);
    expect(woche(neu, '2027-01-11', ENTWURF_ID)[0]!.balken.some((b) => b.entwurf)).toBe(false);
    const geaendert = mitEntwurf(g, eintrag({ von: '09:00' }));
    expect(geaendert.eintraege).toHaveLength(1);
    const mo = woche(geaendert, '2027-01-11', 'e1')[0]!;
    expect(mo.balken.find((b) => b.entwurf)?.vonZeit).toBe('09:00');
  });

  it('was jetzt läuft, was danach kommt, Lücken', () => {
    const g = gp([eintrag()]);
    const tag = woche(g, '2027-01-11')[0]!;
    expect(jetztDanach(g, tag, 8 * 60)).toEqual({
      jetzt: { ebene: 'fest', text: '„Foyer“', bis: '22:00' },
      danach: { ebene: 'rueckfall', text: 'Rückfall', ab: '22:00' },
      luecken: 2,
    });
    expect(jetztDanach(g, tag, null)).toEqual({ jetzt: null, danach: null, luecken: 2 });
    expect(jetztDanach(gp([]), woche(gp([]), '2027-01-11')[0]!, null).luecken).toBe(0);
  });
});
