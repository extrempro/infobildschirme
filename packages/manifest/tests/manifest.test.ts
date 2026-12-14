import { aufloesen } from '@infobildschirme/schedule';
import { describe, expect, it } from 'vitest';
import {
  kanonisch,
  manifestPruefen,
  planAus,
  umschlagSchema,
  type Manifest,
} from '../src/index.ts';

const SHA_A = 'a'.repeat(64);
/** The fixed entry of the example (the schedule holds several kinds). */
const fest = (m: Manifest) =>
  m.zeitplan[0] as Extract<Manifest['zeitplan'][number], { modus: 'fest' }>;
const SHA_B = 'b'.repeat(64);
const PLAYLIST = '00000000-0000-4000-8000-000000000101';

function beispiel(): Manifest {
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
    abschaltzeit: { aus_ab: '23:00', an_um: '06:00', wochenende: false },
    zeitplan: [
      {
        id: '00000000-0000-4000-8000-000000000201',
        art: 'standard',
        modus: 'fest',
        playlist_id: PLAYLIST,
        tage: [1, 2, 3, 4, 5, 6, 7],
        von: '07:00',
        bis: '22:00',
        gueltig_ab: null,
        gueltig_bis: null,
      },
    ],
    playlists: [
      {
        id: PLAYLIST,
        name: 'Foyer',
        folien: [
          {
            id: '00000000-0000-4000-8000-000000000301',
            art: 'bild',
            dauer_ms: 10_000,
            datei: SHA_A,
          },
          {
            id: '00000000-0000-4000-8000-000000000302',
            art: 'video',
            dauer_ms: 31_500,
            datei: SHA_B,
          },
        ],
      },
    ],
    dateien: [
      { sha256: SHA_A, groesse: 120_000, mime: 'image/webp' },
      { sha256: SHA_B, groesse: 8_000_000, mime: 'video/mp4' },
    ],
  };
}

describe('manifestPruefen', () => {
  it('accepts a valid manifest', () => {
    expect(manifestPruefen(beispiel())).toEqual(beispiel());
  });

  it('accepts a manifest without shutdown time, schedule and playlists', () => {
    const m = { ...beispiel(), abschaltzeit: null, zeitplan: [], playlists: [], dateien: [] };
    expect(() => manifestPruefen(m)).not.toThrow();
  });

  it('accepts an emergency and rejects an empty or too long text', () => {
    const notfall = {
      id: '00000000-0000-4000-8000-0000000000f1',
      text: 'Bitte verlassen Sie das Gebäude.',
      seit: '2027-01-13T10:00:00.000Z',
    };
    expect(manifestPruefen({ ...beispiel(), notfall }).notfall).toEqual(notfall);
    expect(planAus(manifestPruefen({ ...beispiel(), notfall })).notfall).toEqual({
      id: notfall.id,
      text: notfall.text,
    });
    expect(() => manifestPruefen({ ...beispiel(), notfall: { ...notfall, text: '' } })).toThrow();
    expect(() =>
      manifestPruefen({ ...beispiel(), notfall: { ...notfall, text: 'x'.repeat(301) } }),
    ).toThrow();
  });

  it('accepts special entries, entries from the Spielplan and performances', () => {
    const b = beispiel();
    const playlist_id = b.zeitplan[0]!.playlist_id;
    const m = manifestPruefen({
      ...b,
      abschaltzeit: { aus_ab: '23:00', an_um: '06:00', wochenende: false, verlaengern: true },
      zeitplan: [
        ...b.zeitplan,
        {
          id: '00000000-0000-4000-8000-0000000000e1',
          art: 'sonder',
          playlist_id,
          datum: '2027-12-24',
          von: '14:00',
          bis: '24:00',
        },
        {
          id: '00000000-0000-4000-8000-0000000000e2',
          art: 'standard',
          modus: 'spielplan',
          playlist_id,
          tage: [5, 6],
          gueltig_ab: null,
          gueltig_bis: null,
        },
      ],
      vorstellungen: [{ beginn: '2027-01-15T18:30:00.000Z', ende: '2027-01-15T21:30:00.000Z' }],
      einlass_minuten: 45,
    });
    const plan = planAus(m);
    expect(plan.eintraege).toHaveLength(3);
    expect(plan.vorstellungen).toHaveLength(1);
    expect(plan.einlass_minuten).toBe(45);
    expect(plan.abschaltzeit?.verlaengern).toBe(true);
  });

  it('accepts venues at entries, shutdown time, performances and slides (0.73.0)', () => {
    const b = beispiel();
    const playlist_id = b.zeitplan[0]!.playlist_id;
    const orte = ['Spielstätte A'];
    const m = manifestPruefen({
      ...b,
      abschaltzeit: {
        aus_ab: '23:00',
        an_um: '06:00',
        wochenende: false,
        verlaengern: true,
        spielstaetten: orte,
      },
      zeitplan: [
        {
          id: '00000000-0000-4000-8000-0000000000e2',
          art: 'standard',
          modus: 'spielplan',
          playlist_id,
          tage: [5, 6],
          gueltig_ab: null,
          gueltig_bis: null,
          spielstaetten: orte,
        },
      ],
      vorstellungen: [
        {
          beginn: '2027-01-15T18:30:00.000Z',
          ende: '2027-01-15T21:30:00.000Z',
          spielstaette: 'Spielstätte A',
        },
      ],
    });
    const plan = planAus(m);
    expect(plan.abschaltzeit?.spielstaetten).toEqual(orte);
    expect(plan.eintraege[0]).toMatchObject({ spielstaetten: orte });
    expect(plan.vorstellungen?.[0]?.spielstaette).toBe('Spielstätte A');
    // a list is bounded and holds no empty names
    expect(() =>
      manifestPruefen({
        ...m,
        abschaltzeit: { ...m.abschaltzeit!, spielstaetten: [''] },
      }),
    ).toThrow();
    expect(() =>
      manifestPruefen({
        ...m,
        abschaltzeit: {
          ...m.abschaltzeit!,
          spielstaetten: Array.from({ length: 51 }, (_, i) => `Ort ${i}`),
        },
      }),
    ).toThrow();
  });

  it('rejects mixed fields of the entry kinds and an admission out of range', () => {
    const b = beispiel();
    const playlist_id = b.zeitplan[0]!.playlist_id;
    const sonder = {
      id: '00000000-0000-4000-8000-0000000000e1',
      art: 'sonder',
      playlist_id,
      datum: '2027-12-24',
      von: '14:00',
      bis: '18:00',
    };
    expect(() => manifestPruefen({ ...b, zeitplan: [{ ...sonder, tage: [1] }] })).toThrow();
    expect(() =>
      manifestPruefen({ ...b, zeitplan: [{ ...sonder, datum: '24.12.2027' }] }),
    ).toThrow();
    expect(() =>
      manifestPruefen({
        ...b,
        zeitplan: [
          {
            id: sonder.id,
            art: 'standard',
            modus: 'spielplan',
            playlist_id,
            tage: [1],
            von: '10:00',
            gueltig_ab: null,
            gueltig_bis: null,
          },
        ],
      }),
    ).toThrow();
    expect(() => manifestPruefen({ ...b, einlass_minuten: 241 })).toThrow();
  });

  it('accepts exceptions and rejects an end before the start', () => {
    const a = {
      id: '00000000-0000-4000-8000-0000000000a1',
      von: '2027-12-24',
      bis: '2027-12-26',
      wirkung: 'aus',
      gruppe: false,
    };
    expect(planAus(manifestPruefen({ ...beispiel(), ausnahmen: [a] })).ausnahmen).toEqual([a]);
    expect(planAus(manifestPruefen(beispiel())).ausnahmen).toEqual([]);
    expect(() =>
      manifestPruefen({ ...beispiel(), ausnahmen: [{ ...a, bis: '2027-12-23' }] }),
    ).toThrow();
    expect(() =>
      manifestPruefen({ ...beispiel(), ausnahmen: [{ ...a, wirkung: 'feiertag' }] }),
    ).toThrow();
  });

  it('rejects unknown fields', () => {
    expect(() => manifestPruefen({ ...beispiel(), extra: true })).toThrow();
  });

  it('rejects a slide whose file is not listed', () => {
    const m = beispiel();
    m.dateien = m.dateien.slice(0, 1);
    expect(() => manifestPruefen(m)).toThrow(/Datei fehlt/);
  });

  it('rejects an entry whose playlist is missing', () => {
    const m = beispiel();
    m.zeitplan[0]!.playlist_id = '00000000-0000-4000-8000-000000000999';
    expect(() => manifestPruefen(m)).toThrow(/Playlist fehlt/);
  });

  it('rejects invalid times, days and checksums', () => {
    const zeit = beispiel();
    fest(zeit).von = '7:00';
    expect(() => manifestPruefen(zeit)).toThrow();
    const tage = beispiel();
    fest(tage).tage = [1, 1];
    expect(() => manifestPruefen(tage)).toThrow();
    const sha = beispiel();
    sha.dateien[0]!.sha256 = 'A'.repeat(64);
    expect(() => manifestPruefen(sha)).toThrow();
  });

  it('accepts a rotation of 90, 180 or 270 degrees only', () => {
    const m = beispiel();
    m.bildschirm.drehung = 270;
    expect(manifestPruefen(m).bildschirm.drehung).toBe(270);
    const falsch = beispiel() as unknown as { bildschirm: { drehung: number } };
    falsch.bildschirm.drehung = 45;
    expect(() => manifestPruefen(falsch)).toThrow();
    falsch.bildschirm.drehung = 0;
    expect(() => manifestPruefen(falsch)).toThrow();
  });

  it('accepts the position of an offset group (0–199)', () => {
    const m = beispiel();
    m.bildschirm.versatz = 2;
    expect(manifestPruefen(m).bildschirm.versatz).toBe(2);
    const falsch = beispiel() as unknown as { bildschirm: { versatz: number } };
    falsch.bildschirm.versatz = -1;
    expect(() => manifestPruefen(falsch)).toThrow();
    falsch.bildschirm.versatz = 1.5;
    expect(() => manifestPruefen(falsch)).toThrow();
  });

  it('allows 24:00 only as the end', () => {
    const ende = beispiel();
    fest(ende).bis = '24:00';
    expect(() => manifestPruefen(ende)).not.toThrow();
    const start = beispiel();
    fest(start).von = '24:00';
    expect(() => manifestPruefen(start)).toThrow();
  });
});

describe('kanonisch', () => {
  it('gives the same text regardless of key order', () => {
    expect(kanonisch({ b: 1, a: { d: [{ y: 1, x: 2 }], c: null } })).toBe(
      '{"a":{"c":null,"d":[{"x":2,"y":1}]},"b":1}',
    );
  });
});

describe('planAus', () => {
  it('feeds the schedule resolution', () => {
    const plan = planAus(beispiel());
    expect(aufloesen(plan, new Date('2027-01-13T10:00:00Z'))).toMatchObject({
      art: 'playlist',
      playlist_id: PLAYLIST,
    });
    expect(aufloesen(plan, new Date('2027-01-13T22:30:00Z')).art).toBe('aus');
  });
});

describe('umschlagSchema', () => {
  it('checks the signed envelope', () => {
    const umschlag = {
      version: '0123456789abcdef0123456789abcdef',
      erstellt_am: '2027-01-13T10:00:00.000Z',
      inhalt: kanonisch(beispiel()),
      signatur: 'MEUCIQ==',
      zertifikat: '-----BEGIN CERTIFICATE-----\nMII…',
    };
    expect(umschlagSchema.parse(umschlag)).toEqual(umschlag);
    expect(() => umschlagSchema.parse({ ...umschlag, version: 'x' })).toThrow();
  });
});

describe('Darstellung', () => {
  it('Schriften müssen als font/woff2 in „dateien“ stehen; Farben nur #rrggbb', () => {
    const m = beispiel() as unknown as Record<string, unknown> & {
      dateien: { sha256: string; groesse: number; mime: string }[];
    };
    const schrift = 'f'.repeat(64);
    m.darstellung = {
      farben: ['#123456'],
      kopf: [{ sparte: null, links: 'A', rechts: 'B' }],
      fuss: null,
      schriften: { titel: schrift, text: null },
    };
    expect(() => manifestPruefen(m)).toThrow();
    m.dateien.push({ sha256: schrift, groesse: 100, mime: 'font/woff2' });
    expect(manifestPruefen(m).darstellung!.schriften.titel).toBe(schrift);
    (m.darstellung as { farben: string[] }).farben = ['rot'];
    expect(() => manifestPruefen(m)).toThrow();
  });

  it('Logo muss als Bild (image/webp) in „dateien“ stehen', () => {
    const m = beispiel() as unknown as Record<string, unknown> & {
      dateien: { sha256: string; groesse: number; mime: string }[];
    };
    const logo = 'e'.repeat(64);
    m.darstellung = {
      farben: ['#123456'],
      kopf: [],
      fuss: null,
      schriften: { titel: null, text: null },
      logo,
    };
    expect(() => manifestPruefen(m)).toThrow();
    m.dateien.push({ sha256: logo, groesse: 100, mime: 'font/woff2' });
    expect(() => manifestPruefen(m)).toThrow();
    m.dateien[m.dateien.length - 1]!.mime = 'image/webp';
    expect(manifestPruefen(m).darstellung!.logo).toBe(logo);
  });
});

describe('Vorlagen und Spielplan', () => {
  const PROD = '00000000-0000-4000-8000-000000000401';
  function mitVorlagen(): Manifest {
    const m = beispiel();
    m.playlists[0]!.folien.push(
      {
        id: '00000000-0000-4000-8000-000000000303',
        art: 'vorlage',
        vorlage: 'fokus',
        dauer_ms: 12_000,
        produktion: PROD,
        termine: 3,
        bild: true,
        leer: 'ueberspringen',
        titel: null,
        untertitel: null,
      },
      {
        id: '00000000-0000-4000-8000-000000000304',
        art: 'vorlage',
        vorlage: 'heute',
        dauer_ms: 12_000,
        spielstaette: null,
        leer: 'hinweis',
      },
    );
    m.spielplan = {
      stand: '2027-01-13T09:00:00.000Z',
      produktionen: [
        {
          id: PROD,
          titel: 'Produktion X',
          untertitel: null,
          leitung: [{ rolle: 'Inszenierung', namen: ['[Name]'] }],
          bild: { datei: SHA_A, nachweis: 'Foto: [Name]', alt: null },
        },
      ],
      termine: [
        {
          id: '101',
          produktion: PROD,
          beginn: '2027-01-13T18:00:00.000Z',
          ende: null,
          spielstaette: 'Großes Haus',
          kartenstatus: 'Restkarten',
          hinweis: 'Premiere',
        },
      ],
    };
    return m;
  }

  it('accepts template slides with a Spielplan snapshot', () => {
    expect(manifestPruefen(mitVorlagen())).toEqual(mitVorlagen());
  });

  it('rejects template slides without a Spielplan snapshot', () => {
    const m = mitVorlagen();
    delete m.spielplan;
    expect(() => manifestPruefen(m)).toThrow(/Vorlage ohne/);
  });

  it('rejects an image or a performance without its reference', () => {
    const bild = mitVorlagen();
    bild.spielplan!.produktionen[0]!.bild!.datei = 'c'.repeat(64);
    expect(() => manifestPruefen(bild)).toThrow(/Datei fehlt/);
    const termin = mitVorlagen();
    termin.spielplan!.termine[0]!.produktion = '00000000-0000-4000-8000-000000000999';
    expect(() => manifestPruefen(termin)).toThrow(/Produktion fehlt/);
  });

  it('rejects unknown templates, ticket states and too many dates', () => {
    const vorlage = mitVorlagen() as unknown as { playlists: { folien: { vorlage?: string }[] }[] };
    vorlage.playlists[0]!.folien[2]!.vorlage = 'woche';
    expect(() => manifestPruefen(vorlage)).toThrow();
    const status = mitVorlagen() as unknown as {
      spielplan: { termine: { kartenstatus: string }[] };
    };
    status.spielplan.termine[0]!.kartenstatus = 'Tickets';
    expect(() => manifestPruefen(status)).toThrow();
    const anzahl = mitVorlagen();
    (anzahl.playlists[0]!.folien[2] as { termine: number }).termine = 61;
    expect(() => manifestPruefen(anzahl)).toThrow();
  });
});

describe('Kampagnen', () => {
  const K = '00000000-0000-4000-8000-000000000901';
  function mitKampagne(inhalt: Record<string, unknown>): unknown {
    const m = beispiel();
    m.playlists[0]!.folien.push({
      id: '00000000-0000-4000-8000-000000000303',
      art: 'kampagne',
      kampagne: K,
      dauer_ms: 10_000,
    });
    return {
      ...m,
      kampagnen: [
        {
          id: K,
          ab: '2027-01-13T00:00:00.000Z',
          von: '2027-01-13',
          bis: null,
          tageszeit: 'ab16',
          inhalt,
          einblendung: { art: 'text', text: 'Tickets an der Kasse' },
          termine: [
            { beginn: '2027-01-20T18:00:00.000Z', terminart: 'Premiere', kartenstatus: null },
          ],
        },
      ],
    };
  }
  it('nimmt eine Kampagnen-Folie mit Datei an', () => {
    expect(() => manifestPruefen(mitKampagne({ art: 'video', datei: SHA_B }))).not.toThrow();
  });
  it('lehnt fehlende Datei, fehlende Kampagne und zu lange Einblendung ab', () => {
    expect(() => manifestPruefen(mitKampagne({ art: 'bild', datei: 'c'.repeat(64) }))).toThrow(
      /Datei fehlt/,
    );
    const ohne = mitKampagne({ art: 'bild', datei: SHA_A }) as Manifest;
    expect(() => manifestPruefen({ ...ohne, kampagnen: [] })).toThrow(/Kampagne fehlt/);
    const lang = mitKampagne({ art: 'bild', datei: SHA_A }) as Manifest;
    lang.kampagnen![0]!.einblendung = { art: 'text', text: 'x'.repeat(61) };
    expect(() => manifestPruefen(lang)).toThrow();
  });
  it('Fokus-Weg braucht den Spielplan', () => {
    const fokus = {
      art: 'fokus',
      folie: {
        id: '00000000-0000-4000-8000-000000000902',
        art: 'vorlage',
        vorlage: 'fokus',
        dauer_ms: 12_000,
        produktion: '00000000-0000-4000-8000-000000000903',
        termine: 60,
        besetzung: true,
        bild: true,
        leer: 'zeigen',
        titel: null,
        untertitel: null,
      },
    };
    expect(() => manifestPruefen(mitKampagne(fokus))).toThrow(/ohne „spielplan“/);
    expect(() =>
      manifestPruefen({
        ...(mitKampagne(fokus) as Manifest),
        spielplan: { stand: null, produktionen: [], termine: [] },
      }),
    ).not.toThrow();
  });

  it('ein Feld „layout“ (bis 0.91.0) wird abgelehnt', () => {
    const m = beispiel() as unknown as Record<string, unknown>;
    m.layout = { art: 'vollbild', zonen: [{ id: 'haupt' }] };
    expect(() => manifestPruefen(m)).toThrow();
  });
});
