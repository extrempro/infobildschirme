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
  it('liest Medium, Text und Baustein aus den Feldern z{i}_…', () => {
    const z = zonenAusFormular(
      'seite',
      formular({
        z0_art: 'medium',
        z0_medium: M,
        z1_art: 'baustein',
        z1_baustein: 'termine',
        z1_produktion: '',
        z1_spielstaette: 'Spielstätte A',
        z1_kartenstatus: 'ja',
      }),
    );
    const s = pruefen('seite', z);
    expect(s.success).toBe(true);
    expect(s.data!.zonen).toEqual([
      { art: 'medium', medium: M },
      { ...leererBaustein('termine'), spielstaette: 'Spielstätte A' },
    ]);
    // alignment (from 0.86.0)
    const a = pruefen(
      'vollbild',
      zonenAusFormular(
        'vollbild',
        formular({ z0_art: 'text', z0_titel: 'T', z0_ausrichtung: 'mitte', z0_senkrecht: 'unten' }),
      ),
    );
    expect(a.data!.zonen[0]).toMatchObject({ ausrichtung: 'mitte', senkrecht: 'unten' });
    const falsch = pruefen(
      'vollbild',
      zonenAusFormular('vollbild', formular({ z0_titel: 'T', z0_ausrichtung: 'block' })),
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
  it('verlangt Titel, Produktion und erlaubte Dauer; Fuß-Raster gibt es nicht mehr', () => {
    const fehler = (r: ReturnType<typeof pruefen>) => r.error?.issues[0]?.message;
    expect(fehler(pruefen('vollbild', [leereZone('haupt')]))).toBe('Gib einen Titel ein.');
    expect(fehler(pruefen('vollbild', [leererBaustein('produktion')]))).toBe(
      'Wähle eine Produktion.',
    );
    // from 0.88.0 the foot strip belongs to the playlist
    expect(pruefen('fuss', [leereZone(), leereZone()]).success).toBe(false);
    expect(pruefen('seite_fuss', [leereZone(), leereZone(), leereZone()]).success).toBe(false);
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
    expect(zonenLesen('seite', [{ art: 'kaputt' }])).toEqual([leereZone(), leereZone()]);
    expect(zonenLesen('vollbild', null)).toEqual([leereZone('haupt')]);
  });
});

describe('zonenText', () => {
  it('beschreibt die Zonen kurz', () => {
    expect(
      zonenText(
        [{ art: 'medium', medium: M }, leererBaustein('premiere')],
        new Map([[M, 'Plakat']]),
      ),
    ).toBe('Plakat · Nächste Premiere');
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
      form({ name: 'S', raster: 'vollbild', dauer_s: '1', z0_titel: 'A' }),
    );
    expect(g).toMatchObject({ ok: false, feld: 'dauer_s' });
  });
});
