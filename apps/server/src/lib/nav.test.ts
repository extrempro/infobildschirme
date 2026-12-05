import { describe, expect, it } from 'vitest';
import { MAX_HAUPTBEREICHE, activeItem, buildNav, isCurrent } from './nav.ts';

describe('Navigation', () => {
  it('zeigt Verwaltung nur mit dem Recht (weglassen statt ausgrauen)', () => {
    expect(buildNav({ verwaltung: false }).map((i) => i.label)).toEqual(['Übersicht']);
    expect(buildNav({ verwaltung: true }).map((i) => i.label)).toEqual(['Übersicht', 'Verwaltung']);
  });

  it('hat höchstens fünf Hauptbereiche', () => {
    expect(buildNav({ verwaltung: true }).length).toBeLessThanOrEqual(MAX_HAUPTBEREICHE);
  });

  it('findet den aktiven Hauptbereich', () => {
    const nav = buildNav({ verwaltung: true });
    expect(activeItem(nav, '/')?.label).toBe('Übersicht');
    expect(activeItem(nav, '/verwaltung/benutzer/x')?.label).toBe('Verwaltung');
    expect(activeItem(nav, '/konto')).toBeUndefined();
    expect(isCurrent({ href: '/verwaltung/benutzer', label: '' }, '/verwaltung/benutzer/1')).toBe(
      true,
    );
  });
});
