import { describe, expect, it } from 'vitest';
import {
  computeAccess,
  darf,
  darfSteuern,
  inhaltsBereiche,
  inhaltsKontext,
  notfallBeendenBereiche,
  notfallBereiche,
  rolleText,
  bereicheMit,
  hatFunktion,
  nurSchalten,
  nurSchmal,
  hinweisBereiche,
  hinweisKontext,
  schaltBereiche,
  schaltKontext,
  type Bereich,
  type RollenZuweisung,
} from './rights.ts';

const A: Bereich = {
  id: '11111111-1111-4111-8111-111111111111',
  kuerzel: 'oeffentlich',
  name: 'Öffentlich',
  funktionen: ['seiten', 'kampagnen'],
};
const B: Bereich = {
  id: '22222222-2222-4222-8222-222222222222',
  kuerzel: 'intern',
  name: 'Intern',
  funktionen: ['seiten'],
};
const C: Bereich = {
  id: '33333333-3333-4333-8333-333333333333',
  kuerzel: 'c',
  name: 'Bereich C',
  funktionen: [],
};
const ALLE = [A, B, C];
const S = '44444444-4444-4444-8444-444444444444';

const r = (
  rolle: RollenZuweisung['rolle'],
  bereich: string | null = null,
  standort: string | null = null,
): RollenZuweisung => ({
  rolle,
  bereich_id: bereich,
  standort_id: standort,
});

describe('computeAccess', () => {
  it('Verwaltung sieht alle Bereiche mit voller Sicht', () => {
    const z = computeAccess([r('verwaltung')], ALLE, null);
    expect(z.voll).toBe(true);
    expect(z.kontext.bereiche).toEqual([A.id, B.id, C.id]);
    expect(darf(z, 'verwaltung')).toBe(true);
  });

  it('Redaktion sieht nur ihren Bereich und keine Verwaltung', () => {
    const z = computeAccess([r('redaktion', A.id)], ALLE, null);
    expect(z.voll).toBe(false);
    expect(z.bereiche.map((b) => b.id)).toEqual([A.id]);
    expect(z.kontext).toEqual({ bereiche: [A.id], voll: false, standorte: [] });
    expect(darf(z, 'verwaltung')).toBe(false);
  });

  it('mehrere Rollen ergeben mehrere Bereiche, die Auswahl schränkt den Kontext ein', () => {
    const z = computeAccess([r('redaktion', A.id), r('notfall', C.id)], ALLE, C.id);
    expect(z.bereiche.map((b) => b.id)).toEqual([A.id, C.id]);
    expect(z.auswahl).toBe(C.id);
    expect(z.kontext.bereiche).toEqual([C.id]);
  });

  it('eine Auswahl außerhalb der Rechte wird ignoriert', () => {
    const z = computeAccess([r('redaktion', A.id)], ALLE, B.id);
    expect(z.auswahl).toBeNull();
    expect(z.kontext.bereiche).toEqual([A.id]);
  });

  it('„Bildschirme pflegen“ gibt keinen Bereich, aber die Standorte im Kontext', () => {
    const z = computeAccess([r('bildschirme_pflegen', null, S)], ALLE, null);
    expect(z.bereiche).toEqual([]);
    expect(z.kontext).toEqual({ bereiche: [], voll: false, standorte: [S] });
    expect(darf(z, 'bildschirme')).toBe(true);
    expect(darfSteuern(z, { standort_id: S })).toBe(true);
    expect(darfSteuern(z, { standort_id: A.id })).toBe(false);
  });

  it('Redaktion sieht Bildschirme, steuert sie aber nicht', () => {
    const z = computeAccess([r('redaktion', A.id)], ALLE, null);
    expect(darf(z, 'bildschirme')).toBe(true);
    expect(darfSteuern(z, { standort_id: S })).toBe(false);
  });

  it('ohne Zugriff ist nichts erlaubt', () => {
    expect(darf(null, 'angemeldet')).toBe(false);
  });
});

describe('rolleText', () => {
  it('nennt Rolle und Geltung', () => {
    expect(rolleText(r('redaktion', A.id), ALLE)).toBe('Redaktion · Öffentlich');
    expect(
      rolleText(r('bildschirme_pflegen', null, S), ALLE, [{ id: S, name: 'Standort A' }]),
    ).toBe('Bildschirme pflegen · Standort A');
    expect(rolleText(r('verwaltung'), ALLE)).toBe('Verwaltung (IT)');
  });
});

describe('Inhalte', () => {
  it('Redaktion bearbeitet nur ihre Bereiche, Notfall-Rolle keine Inhalte', () => {
    const z = computeAccess([r('redaktion', A.id), r('notfall', B.id)], ALLE, null);
    expect(darf(z, 'inhalte')).toBe(true);
    expect(inhaltsBereiche(z)).toEqual([A.id]);
    expect(inhaltsKontext(z)).toEqual({ bereiche: [A.id], voll: false, standorte: [] });
  });

  it('nur Notfall oder nur Bildschirme pflegen: kein Zugang zu Inhalten', () => {
    const notfall = computeAccess([r('notfall', A.id)], ALLE, null);
    expect(darf(notfall, 'inhalte')).toBe(false);
    expect(inhaltsBereiche(notfall)).toEqual([]);
    const pflegen = computeAccess([r('bildschirme_pflegen', null, S)], ALLE, null);
    expect(darf(pflegen, 'inhalte')).toBe(false);
    expect(inhaltsKontext(pflegen).standorte).toEqual([]);
  });

  it('der gewählte Bereich im Kopf schränkt ein', () => {
    const z = computeAccess([r('redaktion', A.id), r('lokale_redaktion', C.id)], ALLE, C.id);
    expect(inhaltsBereiche(z)).toEqual([C.id]);
    const notfallAuswahl = computeAccess([r('redaktion', A.id), r('notfall', B.id)], ALLE, B.id);
    expect(inhaltsBereiche(notfallAuswahl)).toEqual([]);
  });

  it('Verwaltung bearbeitet alle Bereiche', () => {
    const z = computeAccess([r('verwaltung')], ALLE, null);
    expect(darf(z, 'inhalte')).toBe(true);
    expect(inhaltsBereiche(z)).toEqual([A.id, B.id, C.id]);
  });
});

describe('Notfall', () => {
  // Notfall is a function of the area (0.111.0)
  const NA: Bereich = { ...A, funktionen: [...A.funktionen, 'notfall'] };
  const NB: Bereich = { ...B, funktionen: ['notfall'] };
  const MIT = [NA, NB, C];
  it('IT und Rolle Notfall dürfen; nur in ihren Bereichen mit der Funktion', () => {
    const it_ = computeAccess([r('verwaltung')], MIT, null);
    expect(darf(it_, 'notfall')).toBe(true);
    expect(notfallBereiche(it_)).toEqual([A.id, B.id]);
    // ending also works where the function was switched off since
    expect(notfallBeendenBereiche(it_)).toEqual([A.id, B.id, C.id]);
    const n = computeAccess([r('notfall', A.id), r('redaktion', B.id)], MIT, null);
    expect(darf(n, 'notfall')).toBe(true);
    expect(notfallBereiche(n)).toEqual([A.id]);
    const red = computeAccess([r('redaktion', A.id)], MIT, null);
    expect(darf(red, 'notfall')).toBe(false);
    expect(notfallBereiche(red)).toEqual([]);
  });
  it('ohne die Funktion kein Notfall, auch nicht mit der Rolle', () => {
    const n = computeAccess([r('notfall', C.id)], MIT, null);
    expect(darf(n, 'notfall')).toBe(false);
    expect(notfallBereiche(n)).toEqual([]);
    expect(notfallBeendenBereiche(n)).toEqual([C.id]);
  });
});

describe('Funktionen je Bereich', () => {
  it('bereicheMit und hatFunktion', () => {
    const z = computeAccess([r('redaktion', A.id), r('redaktion', C.id)], ALLE, null);
    expect(bereicheMit(z, 'kampagnen')).toEqual([A.id]);
    expect(bereicheMit(z, 'seiten')).toEqual([A.id]);
    expect(hatFunktion(z, A.id, 'kampagnen')).toBe(true);
    expect(hatFunktion(z, B.id, 'seiten')).toBe(false);
    const it = computeAccess([r('verwaltung', null)], ALLE, null);
    expect(bereicheMit(it, 'seiten')).toEqual([A.id, B.id]);
  });
});

describe('Wegweiser schalten (0.74.0)', () => {
  const W: Bereich = { ...B, funktionen: ['wegweiser'] };
  const X: Bereich = { ...C, funktionen: ['wegweiser'] };
  const BEREICHE = [A, W, X];

  it('nur schalten: kein Bereich im Kontext, nur die Schalt-Bereiche mit Wegweiser', () => {
    const z = computeAccess(
      [r('wegweiser_schalten', W.id), r('wegweiser_schalten', A.id)],
      BEREICHE,
      null,
    );
    expect(z.bereiche).toEqual([]);
    expect(z.kontext.bereiche).toEqual([]);
    expect(darf(z, 'wegweiser')).toBe(true);
    expect(darf(z, 'inhalte')).toBe(false);
    expect(darf(z, 'bildschirme')).toBe(false);
    // area A has no wayfinding function
    expect(schaltBereiche(z)).toEqual([W.id]);
    expect(schaltKontext(z)).toEqual({
      bereiche: [],
      voll: false,
      standorte: [],
      schalten: [W.id],
    });
    expect(nurSchalten(z)).toBe(true);
  });

  it('mit Redaktion: deren Bereich normal, der andere nur zum Schalten', () => {
    const z = computeAccess(
      [r('redaktion', W.id), r('wegweiser_schalten', W.id), r('wegweiser_schalten', X.id)],
      BEREICHE,
      null,
    );
    expect(schaltKontext(z)).toEqual({
      bereiche: [W.id],
      voll: false,
      standorte: [],
      schalten: [X.id],
    });
    expect(nurSchalten(z)).toBe(false);
    // a chosen area in the header limits to the editor's area
    const gewaehlt = computeAccess(
      [r('redaktion', W.id), r('wegweiser_schalten', X.id)],
      BEREICHE,
      W.id,
    );
    expect(schaltBereiche(gewaehlt)).toEqual([]);
  });

  it('Verwaltung braucht keinen Schalt-Kontext; ohne Rolle darf niemand schalten', () => {
    const it = computeAccess([r('verwaltung')], BEREICHE, null);
    expect(schaltBereiche(it)).toEqual([]);
    expect(darf(it, 'wegweiser')).toBe(true);
    expect(darf(computeAccess([r('notfall', W.id)], BEREICHE, null), 'wegweiser')).toBe(false);
    expect(nurSchalten(computeAccess([r('notfall', W.id)], BEREICHE, null))).toBe(false);
  });
});

describe('Hinweise schreiben (0.76.0)', () => {
  const H: Bereich = { ...B, funktionen: ['hinweise'] };
  const BEREICHE = [A, H];

  it('nur Hinweise: kein Bereich im Kontext, nur die Bereiche mit der Funktion', () => {
    const z = computeAccess(
      [r('hinweise_schreiben', H.id), r('hinweise_schreiben', A.id)],
      BEREICHE,
      null,
    );
    expect(z.bereiche).toEqual([]);
    expect(darf(z, 'hinweise')).toBe(true);
    expect(darf(z, 'inhalte')).toBe(false);
    expect(darf(z, 'wegweiser')).toBe(false);
    expect(hinweisBereiche(z)).toEqual([H.id]);
    expect(hinweisKontext(z)).toEqual({
      bereiche: [],
      voll: false,
      standorte: [],
      hinweise: [H.id],
    });
    expect(nurSchmal(z)).toEqual({ wegweiser: false, hinweise: true });
    expect(nurSchalten(z)).toBe(true);
  });

  it('beide schmalen Rollen zusammen; mit Redaktion keine schmale Ansicht', () => {
    const W: Bereich = { ...C, funktionen: ['wegweiser'] };
    const beide = computeAccess(
      [r('hinweise_schreiben', H.id), r('wegweiser_schalten', W.id)],
      [A, H, W],
      null,
    );
    expect(nurSchmal(beide)).toEqual({ wegweiser: true, hinweise: true });
    const red = computeAccess(
      [r('redaktion', H.id), r('hinweise_schreiben', H.id)],
      BEREICHE,
      null,
    );
    expect(nurSchmal(red)).toBeNull();
    expect(hinweisBereiche(red)).toEqual([]);
    expect(darf(red, 'hinweise')).toBe(true);
    expect(rolleText(r('hinweise_schreiben', H.id), BEREICHE)).toContain('Hinweise schreiben');
  });
});
