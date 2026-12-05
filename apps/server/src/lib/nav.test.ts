import { describe, expect, it } from 'vitest';
import { MAX_HAUPTBEREICHE, activeItem, buildNav, currentSub, isCurrent } from './nav.ts';

describe('Navigation', () => {
  it('zeigt Bereiche nur mit dem Recht (weglassen statt ausgrauen)', () => {
    expect(buildNav({ verwaltung: false, bildschirme: false }).map((i) => i.label)).toEqual([
      'Übersicht',
    ]);
    expect(buildNav({ verwaltung: false, bildschirme: true }).map((i) => i.label)).toEqual([
      'Übersicht',
      'Bildschirme',
    ]);
    expect(buildNav({ verwaltung: true, bildschirme: true }).map((i) => i.label)).toEqual([
      'Übersicht',
      'Bildschirme',
      'Verwaltung',
    ]);
  });

  it('Koppeln und Gruppen nur für die Verwaltung', () => {
    const red = buildNav({ verwaltung: false, bildschirme: true })[1]!;
    expect(red.sub?.map((s) => s.label)).toEqual(['Liste']);
    const it = buildNav({ verwaltung: true, bildschirme: true })[1]!;
    expect(it.sub?.map((s) => s.label)).toEqual(['Liste', 'Gruppen', 'Koppeln']);
  });

  it('markiert den passendsten Unterbereich', () => {
    const sub = buildNav({ verwaltung: true, bildschirme: true })[1]!.sub!;
    expect(currentSub(sub, '/bildschirme/gruppen')?.label).toBe('Gruppen');
    expect(currentSub(sub, '/bildschirme/1234')?.label).toBe('Liste');
  });

  it('hat höchstens fünf Hauptbereiche', () => {
    expect(buildNav({ verwaltung: true, bildschirme: true }).length).toBeLessThanOrEqual(
      MAX_HAUPTBEREICHE,
    );
  });

  it('findet den aktiven Hauptbereich', () => {
    const nav = buildNav({ verwaltung: true, bildschirme: true });
    expect(activeItem(nav, '/')?.label).toBe('Übersicht');
    expect(activeItem(nav, '/verwaltung/benutzer/x')?.label).toBe('Verwaltung');
    expect(activeItem(nav, '/konto')).toBeUndefined();
    expect(isCurrent({ href: '/verwaltung/benutzer', label: '' }, '/verwaltung/benutzer/1')).toBe(
      true,
    );
  });
});
