import { describe, expect, it } from 'vitest';
import { computeAccess, darf, rolleText, type Bereich, type RollenZuweisung } from './rights.ts';

const A: Bereich = {
  id: '11111111-1111-4111-8111-111111111111',
  kuerzel: 'oeffentlich',
  name: 'Öffentlich',
};
const B: Bereich = {
  id: '22222222-2222-4222-8222-222222222222',
  kuerzel: 'intern',
  name: 'Intern',
};
const C: Bereich = { id: '33333333-3333-4333-8333-333333333333', kuerzel: 'c', name: 'Bereich C' };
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
    expect(z.kontext).toEqual({ bereiche: [A.id], voll: false });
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

  it('„Bildschirme pflegen“ allein gibt keinen Bereich', () => {
    const z = computeAccess([r('bildschirme_pflegen', null, S)], ALLE, null);
    expect(z.bereiche).toEqual([]);
    expect(z.kontext.bereiche).toEqual([]);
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
