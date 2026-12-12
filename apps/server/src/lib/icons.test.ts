import { describe, expect, it } from 'vitest';
import { ICONS, iconFuer } from './icons.ts';
import { buildNav, navIcon } from './nav.ts';

describe('iconFuer', () => {
  it('gleiche Bedeutung, gleiches Icon', () => {
    expect(iconFuer('Speichern')).toBe('save');
    expect(iconFuer('Abschaltzeit speichern')).toBe('save');
    expect(iconFuer('Bereich anlegen')).toBe('plus');
    expect(iconFuer('Seite hinzufügen')).toBe('plus');
    expect(iconFuer('Löschen')).toBe('trash');
    expect(iconFuer('Ebene entfernen')).toBe('trash');
    expect(iconFuer('Abbrechen')).toBe('x');
  });
  it('spezielle Wörter gehen vor allgemeinen', () => {
    expect(iconFuer('Passkey hinzufügen')).toBe('key');
    expect(iconFuer('Vollbild beenden')).toBe('minimize');
    expect(iconFuer('Vollbild')).toBe('maximize');
    expect(iconFuer('Notfall jetzt auslösen')).toBe('alert');
    expect(iconFuer('Zeitplan hinzufügen')).toBe('calendar');
    expect(iconFuer('Mit lokalem Konto anmelden')).toBe('login');
    expect(iconFuer('Lokales Konto einladen')).toBe('mail');
    expect(iconFuer('Neuen Screenshot anfordern')).toBe('camera');
    expect(iconFuer('Speichern und weiter')).toBe('save');
  });
  it('Richtungen', () => {
    expect(iconFuer('Zurück')).toBe('arrowleft');
    expect(iconFuer('Vorherige Woche')).toBe('arrowleft');
    expect(iconFuer('Weiter zur Prüfung')).toBe('arrowright');
    expect(iconFuer('Zur Übersicht')).toBe('arrowright');
    expect(iconFuer('Nach oben')).toBe('arrowup');
    expect(iconFuer('Nach unten')).toBe('arrowdown');
  });
  it('Rückfall „check“ und jedes Icon hat Pfade', () => {
    expect(iconFuer('Irgendwas')).toBe('check');
    for (const pfad of Object.values(ICONS)) expect(pfad).toMatch(/^<(path|rect|circle|ellipse)/);
  });
});

describe('navIcon', () => {
  it('jeder Menüpunkt hat ein eigenes Icon', () => {
    const nav = buildNav({ verwaltung: true, bildschirme: true, inhalte: true });
    const alle = nav
      .flatMap((i) => [i, ...(i.sub ?? [])])
      .filter((i) => i.href !== '/bildschirme' || !i.sub);
    for (const i of alle) expect(navIcon(i.href), i.href).not.toBe('arrowright');
    const haupt = nav.map((i) => navIcon(i.href));
    expect(new Set(haupt).size).toBe(haupt.length);
  });
});

describe('iconFuer in Bestätigungen', () => {
  it('Beenden, Sperren, Einspielen, Freigeben', () => {
    expect(iconFuer('Notfall beenden')).toBe('x');
    expect(iconFuer('Kampagne beenden')).toBe('x');
    expect(iconFuer('Gerät sperren')).toBe('lock');
    expect(iconFuer('Jetzt einspielen')).toBe('download');
    expect(iconFuer('Freigabe ändern')).toBe('check');
    expect(iconFuer('Ausschalten')).toBe('power');
    expect(iconFuer('Bildschirm ausmustern')).toBe('archive');
    expect(iconFuer('Neu koppeln')).toBe('link');
    expect(iconFuer('Playlist löschen')).toBe('trash');
  });
});
