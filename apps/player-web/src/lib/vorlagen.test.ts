import type { FokusFolie, HeuteFolie, Manifest, MonatFolie } from '@infobildschirme/manifest';
import { describe, expect, it } from 'vitest';
import {
  besetzungKurz,
  besetzungNamen,
  groessteAnzahl,
  farbeFuer,
  fokusDaten,
  heuteDaten,
  kopfFuer,
  hinweisAktiv,
  monatDaten,
  passt,
  zeigbar,
  seiten,
  titelStufe,
  titelText,
  monatEnde,
  monatSeiten,
  preisText,
} from './vorlagen.ts';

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

const fokus = (e: Partial<FokusFolie> = {}): FokusFolie => ({
  id: id(301),
  art: 'vorlage',
  vorlage: 'fokus',
  dauer_ms: 12_000,
  produktion: X,
  termine: 3,
  bild: true,
  leer: 'ueberspringen',
  titel: null,
  untertitel: null,
  ...e,
});
const heute = (e: Partial<HeuteFolie> = {}): HeuteFolie => ({
  id: id(302),
  art: 'vorlage',
  vorlage: 'heute',
  dauer_ms: 12_000,
  spielstaette: null,
  leer: 'hinweis',
  ...e,
});
const um = (iso: string) => new Date(iso);

describe('fokusDaten', () => {
  it('zeigt die nächsten Termine deutsch formatiert, mit Hinweis und Kartenstatus', () => {
    const d = fokusDaten(manifest(), fokus(), um('2027-01-13T12:00:00Z'))!;
    expect(d.titel).toBe('Produktion X');
    expect(d.spielstaette).toBe('Großes Haus');
    expect(d.leitung).toEqual([
      { rolle: 'Musikalische Leitung', namen: '[Name]' },
      { rolle: 'Inszenierung', namen: '[Name], [Name]' },
    ]);
    // without a look from the server (older manifest): defaults
    expect([d.farbe, d.kopf, d.fuss, d.besetzung, d.reihe, d.stoerer]).toEqual([
      null,
      null,
      null,
      null,
      null,
      null,
    ]);
    expect(d.termine).toEqual([
      {
        id: '101',
        wochentag: 'Mi',
        datum: '13.1.',
        uhrzeit: '19:30',
        hinweis: 'Premiere · Restkarten',
        ort: null,
      },
      { id: '102', wochentag: 'Sa', datum: '16.1.', uhrzeit: '19:00', hinweis: null, ort: null },
      {
        id: '103',
        wochentag: 'So',
        datum: '17.1.',
        uhrzeit: '16:00',
        hinweis: 'Ausverkauft',
        ort: null,
      },
    ]);
    expect(d.bild).toEqual({ url: `medien/${SHA}`, nachweis: 'Foto: [Name]', alt: 'Szene' });
  });

  it('Darstellung: feste Farbe je Produktion, Kopf der Sparte, Fuß, Besetzung', () => {
    const m = manifest();
    m.spielplan!.produktionen[0]!.sparte = 'Sparte A';
    m.spielplan!.produktionen[0]!.besetzung = 'Mit [Name 1], [Name 2]';
    m.darstellung = {
      farben: ['#111111', '#222222', '#333333'],
      kopf: [
        { sparte: null, links: 'Allgemein L', rechts: 'Allgemein R' },
        { sparte: 'sparte a', links: 'A L', rechts: 'A R' },
      ],
      fuss: 'www.example.com',
      schriften: { titel: null, text: null },
    };
    const d = fokusDaten(m, fokus(), um('2027-01-13T12:00:00Z'))!;
    expect(d.farbe).toBe(farbeFuer(m.darstellung.farben, X));
    expect(fokusDaten(m, fokus(), um('2027-01-14T12:00:00Z'))!.farbe).toBe(d.farbe);
    expect(d.kopf).toEqual({ links: 'A L', rechts: 'A R' });
    expect(d.fuss).toBe('www.example.com');
    expect(d.besetzung).toBe('Mit [Name 1], [Name 2]');
    expect(fokusDaten(m, fokus({ besetzung: false }), um('2027-01-13T12:00:00Z'))!.besetzung).toBe(
      null,
    );
  });

  it('Reihe und Störer; ein Hinweis, der schon Störer ist, fehlt am Termin', () => {
    const m = manifest();
    Object.assign(m.spielplan!.produktionen[0]!, { reihe: 'Reihe A', stoerer: 'Premiere' });
    const d = fokusDaten(m, fokus(), um('2027-01-13T12:00:00Z'))!;
    expect([d.reihe, d.stoerer]).toEqual(['Reihe A', 'Premiere']);
    expect(d.termine[0]!.hinweis).toBe('Restkarten');
  });

  it('farbeFuer und kopfFuer', () => {
    expect(farbeFuer([], X)).toBeNull();
    const farben = ['#111111', '#222222', '#333333', '#444444'];
    const gewaehlt = new Set(Array.from({ length: 40 }, (_, i) => farbeFuer(farben, id(i))));
    expect(gewaehlt.size).toBeGreaterThan(1);
    expect(kopfFuer([{ sparte: null, links: 'L', rechts: 'R' }], 'Sparte B')).toEqual({
      links: 'L',
      rechts: 'R',
    });
    expect(kopfFuer([{ sparte: 'Sparte A', links: 'L', rechts: 'R' }], null)).toBeNull();
  });

  it('mehrere Spielstätten: an jedem Termin', () => {
    const m = manifest();
    m.spielplan!.termine[1]!.spielstaette = 'Studio';
    const d = fokusDaten(m, fokus(), um('2027-01-13T12:00:00Z'))!;
    expect(d.spielstaette).toBeNull();
    expect(d.termine.map((x) => x.ort)).toEqual(['Großes Haus', 'Studio', 'Großes Haus']);
  });

  it('blendet Vergangenes aus und begrenzt die Anzahl', () => {
    const d = fokusDaten(manifest(), fokus({ termine: 1 }), um('2027-01-13T19:00:00Z'))!;
    expect(d.termine.map((x) => x.id)).toEqual(['102']);
  });

  it('eigener Titel und kein Bild, wenn abgewählt', () => {
    const d = fokusDaten(
      manifest(),
      fokus({ titel: 'Eigener Titel', bild: false }),
      um('2027-01-13T12:00:00Z'),
    )!;
    expect(d.titel).toBe('Eigener Titel');
    expect(d.untertitel).toBe('Oper in drei Akten');
    expect(d.bild).toBeNull();
  });

  it('ohne kommende Termine: überspringen oder ohne Termine zeigen', () => {
    const spaeter = um('2027-02-01T12:00:00Z');
    expect(fokusDaten(manifest(), fokus(), spaeter)).toBeNull();
    const d = fokusDaten(manifest(), fokus({ leer: 'zeigen' }), spaeter)!;
    expect(d.termine).toEqual([]);
    expect(d.spielstaette).toBeNull();
  });

  it('überspringt eine Produktion, die nicht mehr im Spielplan ist', () => {
    expect(
      fokusDaten(
        manifest(),
        fokus({ produktion: id(999), leer: 'zeigen' }),
        um('2027-01-13T12:00:00Z'),
      ),
    ).toBeNull();
  });

  it('mehrere Spielstätten: keine im Kopf', () => {
    const m = manifest();
    m.spielplan!.termine[1]!.spielstaette = 'Studio';
    expect(fokusDaten(m, fokus(), um('2027-01-13T12:00:00Z'))!.spielstaette).toBeNull();
  });
});

describe('heuteDaten', () => {
  it('listet die heute noch kommenden Vorstellungen nach Uhrzeit', () => {
    const d = heuteDaten(manifest(), heute(), um('2027-01-13T12:00:00Z'))!;
    expect(d.datum).toBe('Mittwoch, 13.1.');
    expect(d.zeilen.map((z) => [z.uhrzeit, z.titel, z.spielstaette, z.hinweis])).toEqual([
      ['18:00', 'Produktion Y', 'Studio', null],
      ['19:30', 'Produktion X', 'Großes Haus', 'Premiere · Restkarten'],
    ]);
  });

  it('filtert nach Spielstätte und lässt sie dann in den Zeilen weg', () => {
    const d = heuteDaten(
      manifest(),
      heute({ spielstaette: 'Studio' }),
      um('2027-01-13T12:00:00Z'),
    )!;
    expect(d.zeilen.map((z) => [z.id, z.spielstaette])).toEqual([['201', null]]);
  });

  it('nichts mehr heute: Hinweis oder überspringen', () => {
    const abends = um('2027-01-13T20:00:00Z');
    expect(heuteDaten(manifest(), heute(), abends)!.zeilen).toEqual([]);
    expect(heuteDaten(manifest(), heute({ leer: 'ueberspringen' }), abends)).toBeNull();
  });

  it('der Tag richtet sich nach Europe/Berlin (kurz nach Mitternacht)', () => {
    const m = manifest();
    m.spielplan!.termine.push(t('301', Y, '2027-01-13T23:30:00Z', null, null, null));
    // 00:10 local on 14.1.: the 00:30 performance counts as today
    const d = heuteDaten(m, heute(), um('2027-01-13T23:10:00Z'))!;
    expect(d.zeilen.map((z) => [z.id, z.uhrzeit])).toEqual([['301', '00:30']]);
  });
});

describe('zeigbar, seiten, titelStufe', () => {
  it('Medienfolien immer, Vorlagen nur mit Inhalt', () => {
    const m = manifest();
    const spaeter = um('2027-02-01T12:00:00Z');
    expect(zeigbar(m, { id: id(1), art: 'bild', dauer_ms: 1000, datei: SHA }, spaeter)).toBe(true);
    expect(zeigbar(m, fokus(), spaeter)).toBe(false);
    expect(zeigbar(m, heute(), spaeter)).toBe(true);
    expect(zeigbar(null, heute(), spaeter)).toBe(false);
  });

  it('teilt in Seiten, mindestens eine', () => {
    expect(seiten([1, 2, 3, 4, 5], 2)).toEqual([[1, 2], [3, 4], [5]]);
    expect(seiten([], 8)).toEqual([[]]);
  });

  it('stuft den Titel ab statt zu kürzen', () => {
    expect(titelStufe(() => ({ zeilen: 2, woerter: true }))).toBe(112);
    expect(titelStufe((px) => ({ zeilen: px > 92 ? 4 : 3, woerter: true }))).toBe(92);
    expect(titelStufe(() => ({ zeilen: 5, woerter: true }))).toBe(72);
    // a long word („Nussknacker“) must fit as a whole, even with few lines
    expect(titelStufe((px) => ({ zeilen: 2, woerter: px <= 92 }))).toBe(92);
    // a word too wide even at 72 px: further down, never cut below 56 px
    expect(titelStufe((px) => ({ zeilen: 3, woerter: px <= 64 }))).toBe(64);
    expect(titelStufe(() => ({ zeilen: 3, woerter: false }))).toBe(56);
    // too many lines, but every word fits: stays at 72
    expect(titelStufe(() => ({ zeilen: 5, woerter: true }))).toBe(72);
  });
});

describe('Monatsspielplan', () => {
  it('monatEnde: Monatsende, auch des Folgemonats', () => {
    expect(monatEnde('2027-01-13')).toBe('2027-01-31');
    expect(monatEnde('2027-01-25')).toBe('2027-01-31');
    expect(monatEnde('2027-01-25', 1)).toBe('2027-02-28');
    expect(monatEnde('2027-12-28', 1)).toBe('2028-01-31');
    expect(monatEnde('2028-02-10')).toBe('2028-02-29');
  });
  it('preisText', () => {
    expect(preisText({ min: 7, max: 122 })).toBe('€ 7 – 122');
    expect(preisText({ min: 12, max: 12 })).toBe('€ 12');
    expect(preisText({ min: 19.5, max: 19.5 })).toBe('€ 19,50');
    expect(preisText(null)).toBeNull();
  });
  it('monatSeiten: füllt Spalten nach Höhe, Monatskopf je Monat und Seite, Tag einmal', () => {
    const z = (id: string, tag: string, monat = '2027-01') => ({
      id,
      monat,
      monatName: monat === '2027-01' ? 'JANUAR 2027' : 'FEBRUAR 2027',
      tag,
      tagText: tag,
      wochenende: false,
      uhrzeit: '19:00',
      sparte: null,
      oberzeile: null,
      titel: 'X',
      untertitel: null,
      ort: null,
      preis: null,
    });
    const zeilen = [
      z('a', '1'),
      z('b', '1'),
      z('c', '2'),
      z('d', '3', '2027-02'),
      z('e', '4', '2027-02'),
    ];
    // column 100 high, rows 40, heading 20: column 1 = heading + a + b, column 2 = c + heading + d
    const s = monatSeiten(zeilen, 2, 100, () => 40, 20);
    expect(s).toHaveLength(2);
    const art = (sp: (typeof s)[number][number]) =>
      sp.teile.map((t) => (t.art === 'monat' ? t.text : `${t.zeile.id}${t.mitTag ? '+' : ''}`));
    expect(s[0]!.map(art)).toEqual([
      ['JANUAR 2027', 'a+', 'b'],
      ['c+', 'FEBRUAR 2027', 'd+'],
    ]);
    // a new page starts with its month heading and the day again
    expect(s[1]!.map(art)).toEqual([['FEBRUAR 2027', 'e+']]);
    expect(monatSeiten([], 3, 100, () => 40, 20)).toEqual([[]]);
  });
  it('monatSeiten: füllt eine Seite unter zwei Dritteln mit ganzen Tagen des Folgemonats', () => {
    const z = (id: string, tag: string) => ({
      id,
      monat: tag.slice(0, 7),
      monatName: tag.startsWith('2027-01') ? 'JANUAR 2027' : 'FEBRUAR 2027',
      tag,
      tagText: tag,
      wochenende: false,
      uhrzeit: '19:00',
      sparte: null,
      oberzeile: null,
      titel: 'X',
      untertitel: null,
      ort: null,
      preis: null,
    });
    const art = (sp: { teile: { art: string; text?: string; zeile?: { id: string } }[] }) =>
      sp.teile.map((t) => (t.art === 'monat' ? t.text : t.zeile!.id));
    // 2 columns of 100, rows 40, heading 20: capacity 200, January alone fills 100 (< 2/3)
    const zeilen = [
      z('a', '2027-01-30'),
      z('b', '2027-01-31'),
      z('c', '2027-02-01'),
      z('d', '2027-02-02'),
      z('e', '2027-02-02'),
      z('f', '2027-02-03'),
    ];
    const s = monatSeiten(zeilen, 2, 100, () => 40, 20, '2027-01-31');
    expect(s).toHaveLength(1);
    // c fits in column 1? no (20+40+40 = 100, full) → column 2: heading + c + d; e (same day as
    // d) would spill to a new page, so the whole day 2.2. stays off
    expect(s[0]!.map(art)).toEqual([
      ['JANUAR 2027', 'a', 'b'],
      ['FEBRUAR 2027', 'c'],
    ]);
    // a page at least two thirds full stays as it is
    const voll = [
      z('a', '2027-01-29'),
      z('b', '2027-01-30'),
      z('g', '2027-01-30'),
      ...zeilen.slice(1),
    ];
    const t = monatSeiten(voll, 2, 100, () => 40, 20, '2027-01-31');
    expect(t.flat().flatMap(art)).not.toContain('c');
    // no rows in the month any more: the next month fills the page
    const nur = monatSeiten(zeilen.slice(2), 2, 100, () => 40, 20, '2027-01-31');
    expect(nur[0]!.map(art)).toEqual([
      ['FEBRUAR 2027', 'c', 'd'],
      ['e', 'f'],
    ]);
  });
});

describe('titelText', () => {
  it('hält eine Zahl am Anfang beim nächsten Wort', () => {
    expect(titelText('6. Philharmonisches Konzert')).toBe('6.\u00a0Philharmonisches Konzert');
    expect(titelText('Sinfoniekonzert 3 Mahler')).toBe('Sinfoniekonzert 3\u00a0Mahler');
    expect(titelText('Kammerkonzert der Orchesterakademie')).toBe(
      'Kammerkonzert der Orchesterakademie',
    );
  });
});

describe('Besetzung kürzen', () => {
  it('trennt die Namen an Kommas', () => {
    expect(besetzungNamen('Mit [Name 1], [Name 2] ,[Name 3],')).toEqual([
      'Mit [Name 1]',
      '[Name 2]',
      '[Name 3]',
    ]);
    expect(besetzungNamen('Mit [Name 1] / [Name 2]')).toEqual(['Mit [Name 1] / [Name 2]']);
  });
  it('kürzt nach ganzen Namen mit „u. a.“', () => {
    const n = ['Mit [A]', '[B]', '[C]'];
    const nb = (s: string) => s.replace(/ /g, '\u00a0');
    expect(besetzungKurz(n, 3)).toBe(`${nb('Mit [A]')}, [B], [C]`);
    expect(besetzungKurz(n, 9)).toBe(`${nb('Mit [A]')}, [B], [C]`);
    expect(besetzungKurz(n, 2)).toBe(`${nb('Mit [A]')}, [B] u.\u00a0a.`);
    expect(besetzungKurz(n, 0)).toBe(`${nb('Mit [A]')} u.\u00a0a.`);
    // a very long name may still wrap
    const lang = 'Mit [Ein sehr langer Name mit vielen Teilen]';
    expect(besetzungKurz([lang], 1)).toBe(lang);
  });
  it('findet die größte passende Anzahl', () => {
    expect(groessteAnzahl(40, (n) => n <= 17)).toBe(17);
    expect(groessteAnzahl(40, () => true)).toBe(40);
    expect(groessteAnzahl(40, () => false)).toBe(0);
    expect(groessteAnzahl(0, () => true)).toBe(0);
    expect(groessteAnzahl(1, (n) => n <= 1)).toBe(1);
  });
});

describe('Spielstätten und Sparten je Folie (0.73.0)', () => {
  it('passt: ohne Liste oder leer alles, sonst nur die genannten', () => {
    expect(passt(undefined, 'Studio')).toBe(true);
    expect(passt([], null)).toBe(true);
    expect(passt(['Studio'], 'Studio')).toBe(true);
    expect(passt(['Studio'], 'Großes Haus')).toBe(false);
    expect(passt(['Studio'], null)).toBe(false);
  });
  it('Fokus zeigt nur Termine der gewählten Spielstätten', () => {
    const m = manifest();
    m.spielplan!.termine.push(t('104', X, '2027-01-14T18:00:00Z', 'Studio', null, null));
    const d = fokusDaten(m, fokus({ spielstaetten: ['Studio'] }), um('2027-01-13T12:00:00Z'))!;
    expect(d.termine.map((x) => x.id)).toEqual(['104']);
    expect(d.spielstaette).toBe('Studio');
    expect(
      fokusDaten(m, fokus({ spielstaetten: ['Spielstätte Z'] }), um('2027-01-13T12:00:00Z')),
    ).toBeNull();
  });
  it('Monat filtert nach Spielstätte und Sparte', () => {
    const m = manifest();
    m.spielplan!.produktionen[0]!.sparte = 'Sparte A';
    m.spielplan!.produktionen[1]!.sparte = 'Sparte B';
    const monat = (e: Partial<MonatFolie> = {}): MonatFolie => ({
      id: id(303),
      art: 'vorlage',
      vorlage: 'monat',
      dauer_ms: 12_000,
      leer: 'ueberspringen',
      ...e,
    });
    const ids = (f: MonatFolie) =>
      (monatDaten(m, f, um('2027-01-13T06:00:00Z'))?.zeilen ?? []).map((z) => z.id).sort();
    expect(ids(monat())).toEqual(['101', '102', '103', '201', '202']);
    expect(ids(monat({ spielstaetten: ['Studio'] }))).toEqual(['201', '202']);
    expect(ids(monat({ sparten: ['Sparte A'] }))).toEqual(['101', '102', '103']);
    expect(ids(monat({ spielstaetten: ['Studio'], sparten: ['Sparte A'] }))).toEqual([]);
  });
});

describe('Hinweis (0.76.0)', () => {
  const hinweis = {
    id: id(401),
    art: 'vorlage' as const,
    vorlage: 'hinweis' as const,
    dauer_ms: 10_000,
    titel: 'Garderobe heute im 1. Rang',
    text: null,
    symbol: 'garderobe' as const,
    bis: '2027-01-14',
  };
  it('läuft bis einschließlich „bis“ in der Zeitzone des Bildschirms', () => {
    expect(hinweisAktiv(hinweis, um('2027-01-14T22:30:00Z'), 'Europe/Berlin')).toBe(true);
    // 00:30 local on the 15th
    expect(hinweisAktiv(hinweis, um('2027-01-14T23:30:00Z'), 'Europe/Berlin')).toBe(false);
    expect(zeigbar(manifest(), hinweis, um('2027-01-13T12:00:00Z'))).toBe(true);
    expect(zeigbar(manifest(), hinweis, um('2027-02-01T12:00:00Z'))).toBe(false);
  });
});
