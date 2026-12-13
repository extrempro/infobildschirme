import { describe, expect, it } from 'vitest';
import {
  leererBaustein,
  leereZone,
  seitenKuerzel,
  seiteFuerVorschau,
  seiteLesen,
  seiteSchema,
  zonenAusFormular,
  zonenLesen,
  zonenSpeicherform,
  zonenText,
} from './seiten.ts';

const P = '00000000-0000-4000-8000-000000000001';
const M = '00000000-0000-4000-8000-000000000002';

const formular = (werte: Record<string, string>) => {
  const f = new FormData();
  for (const [k, v] of Object.entries(werte)) f.set(k, v);
  return f;
};
const pruefen = (raster: string, zonen: unknown[], dauer_s = '12') =>
  seiteSchema.safeParse({ name: 'Seite', raster, dauer_s, zonen });

describe('seitenKuerzel', () => {
  it('ist zweistellig mit Vorsilbe', () => {
    expect(seitenKuerzel(3)).toBe('SE-03');
    expect(seitenKuerzel(120)).toBe('SE-120');
  });
});

describe('zonenAusFormular', () => {
  it('liest Medium, Text, Baustein und Fußleiste aus den Feldern z{i}_…', () => {
    const z = zonenAusFormular(
      'seite_fuss',
      formular({
        z0_art: 'medium',
        z0_medium: M,
        z1_art: 'baustein',
        z1_baustein: 'termine',
        z1_produktion: '',
        z1_spielstaette: 'Spielstätte A',
        z1_kartenstatus: 'ja',
        z2_uhr: 'ja',
        z2_logo: 'ja',
      }),
    );
    const s = pruefen('seite_fuss', z);
    expect(s.success).toBe(true);
    expect(s.data!.zonen).toEqual([
      { art: 'medium', medium: M },
      {
        ...leererBaustein('termine'),
        spielstaette: 'Spielstätte A',
      },
      {
        art: 'fuss',
        vorstellung: false,
        uhr: true,
        adresse: false,
        logo: true,
        verteilung: 'links',
      },
    ]);
    // alignment (from 0.86.0)
    const a = pruefen(
      'fuss',
      zonenAusFormular(
        'fuss',
        formular({
          z0_art: 'text',
          z0_titel: 'T',
          z0_ausrichtung: 'mitte',
          z0_senkrecht: 'unten',
          z1_uhr: 'ja',
          z1_verteilung: 'verteilt',
        }),
      ),
    );
    expect(a.data!.zonen[0]).toMatchObject({ ausrichtung: 'mitte', senkrecht: 'unten' });
    expect(a.data!.zonen[1]).toMatchObject({ verteilung: 'verteilt' });
    const falsch = pruefen(
      'fuss',
      zonenAusFormular('fuss', formular({ z0_titel: 'T', z0_ausrichtung: 'block', z1_uhr: 'ja' })),
    );
    expect(falsch.success).toBe(false);
  });

  it('nimmt Text als Vorgabe und leert leere Felder', () => {
    const s = pruefen(
      'vollbild',
      zonenAusFormular('vollbild', formular({ z0_titel: ' Hinweis ', z0_text: '' })),
    );
    expect(s.data!.zonen[0]).toEqual({
      art: 'text',
      oberzeile: null,
      titel: 'Hinweis',
      text: null,
      hinweis: null,
      ausrichtung: 'links',
      senkrecht: 'mitte',
    });
  });
});

describe('seiteSchema', () => {
  it('verlangt Titel, Produktion, Inhalt der Fußleiste und erlaubte Dauer', () => {
    const fehler = (r: ReturnType<typeof pruefen>) => r.error?.issues[0]?.message;
    expect(fehler(pruefen('vollbild', [leereZone('haupt')]))).toBe('Gib einen Titel ein.');
    expect(fehler(pruefen('vollbild', [leererBaustein('produktion')]))).toBe(
      'Wähle eine Produktion.',
    );
    expect(
      fehler(
        pruefen('fuss', [
          { ...leererBaustein('woche') },
          { art: 'fuss', vorstellung: false, uhr: false, adresse: false, logo: false },
        ]),
      ),
    ).toBe('Wähle mindestens einen Inhalt für die Fußleiste.');
    expect(fehler(pruefen('fuss', [leererBaustein('woche'), leererBaustein('woche')]))).toBe(
      'Die Fußleiste nimmt nur kleine Bausteine auf.',
    );
    expect(fehler(pruefen('halb', [leererBaustein('woche')]))).toBe(
      'Die Zonen passen nicht zum Raster.',
    );
    expect(fehler(pruefen('vollbild', [leererBaustein('woche')], '2'))).toBe(
      'Die Dauer muss mindestens 3 Sekunden sein.',
    );
    expect(pruefen('vollbild', [{ ...leererBaustein('produktion'), produktion: P }]).success).toBe(
      true,
    );
  });
});

describe('zonenSpeicherform und zonenLesen', () => {
  it('speichert nur die Felder des gewählten Bausteins und liest mit Vorgaben zurück', () => {
    const zonen = [{ ...leererBaustein('heute'), spielstaette: 'Spielstätte A', sparte: 'X' }];
    const gespeichert = zonenSpeicherform(zonen as never);
    expect(gespeichert).toEqual([
      { art: 'baustein', baustein: 'heute', spielstaette: 'Spielstätte A', leer: 'hinweis' },
    ]);
    expect(zonenLesen('vollbild', gespeichert)).toEqual([
      { ...leererBaustein('heute'), spielstaette: 'Spielstätte A' },
    ]);
  });

  it('ersetzt Kaputtes und Fehlendes durch leere Zonen', () => {
    expect(zonenLesen('fuss', [{ art: 'kaputt' }])).toEqual([
      leereZone('haupt'),
      leereZone('fuss'),
    ]);
    expect(zonenLesen('vollbild', null)).toEqual([leereZone('haupt')]);
  });
});

describe('zonenText', () => {
  it('beschreibt die Zonen kurz', () => {
    expect(
      zonenText(
        [
          { art: 'medium', medium: M },
          leererBaustein('premiere'),
          {
            art: 'fuss',
            vorstellung: true,
            uhr: true,
            adresse: false,
            logo: false,
            verteilung: 'links',
          },
        ],
        new Map([[M, 'Plakat']]),
      ),
    ).toBe('Plakat · Nächste Premiere · Fuß: nächste Vorstellung, Uhr');
  });
});

describe('seiteLesen und seiteFuerVorschau', () => {
  const form = (werte: Record<string, string>) => {
    const f = new FormData();
    for (const [k, v] of Object.entries(werte)) f.set(k, v);
    return f;
  };
  const grund = { name: 'Seite', raster: 'seite', dauer_s: '10' };

  it('liest das Formular und nennt das erste Problem', () => {
    const g = seiteLesen(form({ ...grund, z0_titel: 'A', z1_titel: 'B' }));
    expect(g.ok).toBe(true);
    const f = seiteLesen(form({ ...grund, z0_titel: 'A', z1_titel: '' }));
    expect(f).toMatchObject({ ok: false, feld: 'zone1', fehler: 'Gib einen Titel ein.' });
    expect(
      seiteLesen(form({ ...grund, dauer_s: '1', z0_titel: 'A', z1_titel: 'B' })),
    ).toMatchObject({ ok: false, feld: 'dauer_s' });
  });

  it('zeigt nicht gefüllte Zonen in der Vorschau als leer und nennt sie', () => {
    const g = seiteFuerVorschau(
      form({ ...grund, z0_titel: '', z1_art: 'baustein', z1_baustein: 'produktion' }),
    );
    expect(g.ok).toBe(true);
    if (!g.ok) return;
    expect(g.offen).toEqual({ index: 0, fehler: 'Gib einen Titel ein.' });
    expect(g.daten.zonen.map((z) => (z.art === 'text' ? z.titel : z.art))).toEqual([
      'Hauptzone – noch leer',
      'Seitenleiste – noch leer',
    ]);
  });

  it('andere Probleme bleiben Fehler', () => {
    const g = seiteFuerVorschau(
      form({ name: 'S', raster: 'fuss', dauer_s: '10', z0_titel: 'A', z1_art: 'fuss' }),
    );
    expect(g).toMatchObject({ ok: false, feld: 'zone1' });
  });
});
