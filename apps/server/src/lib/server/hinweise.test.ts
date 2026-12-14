import { describe, expect, it } from 'vitest';
import {
  endeFuer,
  endeTexte,
  hinweisPruefen,
  ortsZeitpunkt,
  statusVon,
  vorlagePruefen,
  werteVon,
  type HinweisEintrag,
} from './hinweise.ts';

// Monday, 14.12.2026, 18:04 in Berlin
const jetzt = new Date('2026-12-14T17:04:00Z');
const G = '00000000-0000-4000-8000-000000000101';
const form = (x: Record<string, string | string[]> = {}) => {
  const f = new FormData();
  const werte: Record<string, string | string[]> = {
    titel: 'Garderobe oben geschlossen',
    text: 'Bitte die untere nutzen.',
    symbol: 'garderobe',
    art: 'band',
    gruppe: [G],
    start: 'sofort',
    ende: 'heute',
    ...x,
  };
  for (const [k, v] of Object.entries(werte)) {
    for (const w of Array.isArray(v) ? v : [v]) f.append(k, w);
  }
  return f;
};

describe('Zeiten in Ortszeit', () => {
  it('lokale Zeit, auch an den Tagen der Zeitumstellung', () => {
    expect(ortsZeitpunkt('2026-12-14', '19:30').toISOString()).toBe('2026-12-14T18:30:00.000Z');
    expect(ortsZeitpunkt('2027-03-28', '12:00').toISOString()).toBe('2027-03-28T10:00:00.000Z');
    expect(ortsZeitpunkt('2027-10-31', '12:00').toISOString()).toBe('2027-10-31T11:00:00.000Z');
  });

  it('„bis“: Ende des Tages', () => {
    expect(endeFuer('heute', jetzt)?.toISOString()).toBe('2026-12-14T23:00:00.000Z');
    expect(endeFuer('morgen', jetzt)?.toISOString()).toBe('2026-12-15T23:00:00.000Z');
    expect(endeFuer('woche', jetzt)?.toISOString()).toBe('2026-12-21T23:00:00.000Z');
    expect(endeFuer('datum', jetzt, '2027-01-06')?.toISOString()).toBe('2027-01-06T23:00:00.000Z');
    expect(endeFuer('datum', jetzt, '6.1.2027')).toBeNull();
    expect(endeTexte(jetzt).woche).toEqual({
      label: '1 Woche (Mo 21.12.)',
      wort: 'Mo 21.12. 24 Uhr',
    });
  });
});

describe('Hinweis prüfen', () => {
  it('ab sofort bis heute 24 Uhr', () => {
    const r = hinweisPruefen(form(), jetzt);
    expect(r.ok && r.hinweis).toEqual({
      titel: 'Garderobe oben geschlossen',
      text: 'Bitte die untere nutzen.',
      symbol: 'garderobe',
      art: 'band',
      gruppen: [G],
      ab: jetzt,
      bis: new Date('2026-12-14T23:00:00Z'),
    });
  });

  it('geplant: „Morgen“ zählt vom Beginn an', () => {
    const r = hinweisPruefen(
      form({
        start: 'zeit',
        ab_datum: '2026-12-20',
        ab_zeit: '10:00',
        ende: 'morgen',
        art: 'folie',
      }),
      jetzt,
    );
    expect(r.ok && [r.hinweis.ab.toISOString(), r.hinweis.bis.toISOString()]).toEqual([
      '2026-12-20T09:00:00.000Z',
      '2026-12-21T23:00:00.000Z',
    ]);
  });

  it('läuft schon: Beginn bleibt', () => {
    const seit = new Date('2026-12-14T08:00:00Z');
    const r = hinweisPruefen(form({ start: 'zeit', ab_datum: '' }), jetzt, seit);
    expect(r.ok && r.hinweis.ab).toEqual(seit);
  });

  it('Fehler nennen das Feld', () => {
    const feld = (x: Record<string, string | string[]>) => {
      const r = hinweisPruefen(form(x), jetzt);
      return r.ok ? null : r.feld;
    };
    expect(feld({ titel: '  ' })).toBe('titel');
    expect(feld({ titel: 'x'.repeat(81) })).toBe('titel');
    expect(feld({ text: 'x'.repeat(301) })).toBe('text');
    expect(feld({ symbol: 'einlass' })).toBe('symbol');
    expect(feld({ gruppe: [] })).toBe('gruppen');
    expect(feld({ gruppe: ['foyer'] })).toBe('gruppen');
    expect(feld({ art: 'laufschrift' })).toBe('art');
    expect(feld({ start: 'zeit', ab_datum: '', ab_zeit: '' })).toBe('ab_datum');
    expect(feld({ start: 'zeit', ab_datum: '2026-12-01', ab_zeit: '10:00' })).toBe('ab_datum');
    expect(feld({ start: 'zeit', ab_datum: '2028-12-01', ab_zeit: '10:00' })).toBe('ab_datum');
    expect(feld({ ende: 'datum', bis_datum: '' })).toBe('bis_datum');
    expect(feld({ ende: 'datum', bis_datum: '2026-12-13' })).toBe('bis_datum');
    expect(feld({ ende: 'datum', bis_datum: '2028-01-01' })).toBe('bis_datum');
    expect(feld({ ende: 'nie' })).toBe('ende');
  });
});

describe('Stand und Formularwerte', () => {
  const eintrag = (ab: string, bis: string): HinweisEintrag => ({
    id: '00000000-0000-4000-8000-000000000201',
    bereich_id: '00000000-0000-4000-8000-000000000301',
    titel: 'Aufzug außer Betrieb',
    text: null,
    symbol: 'aufzug',
    art: 'folie',
    ab: new Date(ab),
    bis: new Date(bis),
    gruppen: [{ id: G, name: 'Foyer' }],
    bildschirme: 3,
    status: statusVon({ ab: new Date(ab), bis: new Date(bis) }, jetzt),
  });

  it('läuft, geplant, abgelaufen', () => {
    expect(eintrag('2026-12-14T08:00:00Z', '2026-12-14T23:00:00Z').status).toBe('laeuft');
    expect(eintrag('2026-12-15T08:00:00Z', '2026-12-15T23:00:00Z').status).toBe('geplant');
    expect(eintrag('2026-12-13T08:00:00Z', '2026-12-14T17:04:00Z').status).toBe('abgelaufen');
  });

  it('Werte eines geplanten Hinweises ergeben wieder dieselben Zeiten', () => {
    const e = eintrag('2026-12-20T09:00:00Z', '2026-12-21T23:00:00Z');
    const w = werteVon(e, jetzt);
    expect(w).toMatchObject({
      start: 'zeit',
      ab_datum: '2026-12-20',
      ab_zeit: '10:00',
      ende: 'datum',
      bis_datum: '2026-12-21',
    });
    const r = hinweisPruefen(form({ ...w, gruppe: w.gruppen }), jetzt);
    expect(r.ok && [r.hinweis.ab, r.hinweis.bis]).toEqual([e.ab, e.bis]);
  });
});

describe('Vorlage prüfen', () => {
  const vorlage = (x: Record<string, string>) => {
    const f = new FormData();
    for (const [k, v] of Object.entries({
      titel: 'Bar heute geschlossen',
      bereich: '00000000-0000-4000-8000-000000000301',
      ...x,
    }))
      f.append(k, v);
    return vorlagePruefen(f);
  };
  it('nimmt Titel, Text, Symbol', () => {
    expect(vorlage({ symbol: 'bar' })).toMatchObject({
      ok: true,
      vorlage: { text: null, symbol: 'bar' },
    });
  });
  it('lehnt Leeres und Fremdes ab', () => {
    expect(vorlage({ titel: '' })).toMatchObject({ ok: false, feld: 'titel' });
    expect(vorlage({ symbol: 'x' })).toMatchObject({ ok: false, feld: 'symbol' });
    expect(vorlage({ bereich: 'a' })).toMatchObject({ ok: false, feld: 'bereich' });
  });
});
