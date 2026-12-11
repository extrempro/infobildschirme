import { describe, expect, it } from 'vitest';
import { MAX_HAUPTBEREICHE, activeItem, buildNav, currentSub, isCurrent } from './nav.ts';

describe('Navigation', () => {
  it('zeigt Bereiche nur mit dem Recht (weglassen statt ausgrauen)', () => {
    expect(
      buildNav({ verwaltung: false, bildschirme: false, inhalte: false }).map((i) => i.label),
    ).toEqual(['Übersicht']);
    expect(
      buildNav({ verwaltung: false, bildschirme: true, inhalte: false }).map((i) => i.label),
    ).toEqual(['Übersicht', 'Bildschirme']);
    expect(
      buildNav({ verwaltung: true, bildschirme: true, inhalte: true }).map((i) => i.label),
    ).toEqual(['Übersicht', 'Bildschirme', 'Inhalte', 'Zeitpläne', 'Verwaltung']);
  });

  it('Inhalte und Zeitpläne für die Redaktion', () => {
    const nav = buildNav({ verwaltung: false, bildschirme: true, inhalte: true });
    expect(nav.map((i) => i.label)).toEqual(['Übersicht', 'Bildschirme', 'Inhalte', 'Zeitpläne']);
    expect(nav[2]!.sub?.map((s) => s.label)).toEqual([
      'Medien',
      'Playlists',
      'Vorlagen',
      'Kampagnen',
    ]);
  });

  it('Koppeln und Gruppen nur für die Verwaltung', () => {
    const red = buildNav({ verwaltung: false, bildschirme: true, inhalte: false })[1]!;
    expect(red.sub?.map((s) => s.label)).toEqual(['Liste']);
    const it = buildNav({ verwaltung: true, bildschirme: true, inhalte: true })[1]!;
    expect(it.sub?.map((s) => s.label)).toEqual([
      'Liste',
      'Gruppen',
      'Koppeln',
      'Flotte',
      'Layouts',
    ]);
  });

  it('markiert den passendsten Unterbereich', () => {
    const sub = buildNav({ verwaltung: true, bildschirme: true, inhalte: true })[1]!.sub!;
    expect(currentSub(sub, '/bildschirme/gruppen')?.label).toBe('Gruppen');
    expect(currentSub(sub, '/bildschirme/1234')?.label).toBe('Liste');
    expect(currentSub(sub, '/bildschirme/flotte')?.label).toBe('Flotte');
  });

  it('hat höchstens fünf Hauptbereiche', () => {
    expect(
      buildNav({ verwaltung: true, bildschirme: true, inhalte: true }).length,
    ).toBeLessThanOrEqual(MAX_HAUPTBEREICHE);
  });

  it('findet den aktiven Hauptbereich', () => {
    const nav = buildNav({ verwaltung: true, bildschirme: true, inhalte: true });
    expect(activeItem(nav, '/')?.label).toBe('Übersicht');
    expect(activeItem(nav, '/verwaltung/benutzer/x')?.label).toBe('Verwaltung');
    expect(activeItem(nav, '/konto')).toBeUndefined();
    expect(isCurrent({ href: '/verwaltung/benutzer', label: '' }, '/verwaltung/benutzer/1')).toBe(
      true,
    );
  });
});

describe('Kampagnen im Menü', () => {
  it('nur mit Inhaltsrecht im Bereich „Öffentlich“', () => {
    const sub = (kampagnen?: boolean) =>
      buildNav({ verwaltung: false, bildschirme: false, inhalte: true, kampagnen })
        .find((i) => i.label === 'Inhalte')!
        .sub!.map((i) => i.label);
    expect(sub(true)).toContain('Kampagnen');
    expect(sub(false)).not.toContain('Kampagnen');
  });
});
