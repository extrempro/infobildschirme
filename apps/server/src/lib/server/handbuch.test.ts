import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { eigeneKapitel, inhalt, KAPITEL, nachbarn, themaMit, themen } from './handbuch.ts';

const SRC = join(import.meta.dirname, '..', '..');
const ROUTES = join(SRC, 'routes', '(app)');

function dateien(dir: string, endung: string): string[] {
  return readdirSync(dir).flatMap((n) => {
    const p = join(dir, n);
    return statSync(p).isDirectory() ? dateien(p, endung) : p.endsWith(endung) ? [p] : [];
  });
}

/** Does an address of the app exist as a route (dynamic parts are not used in the handbook)? */
function seiteGibtEs(href: string): boolean {
  const pfad = href.split('?')[0]!.replace(/\/$/, '');
  if (pfad.startsWith('/handbuch/')) return themaMit(pfad.slice(10)) !== null;
  try {
    return statSync(join(ROUTES, pfad, '+page.svelte')).isFile();
  } catch {
    return false;
  }
}

describe('Handbuch', () => {
  it('lädt alle Themen; jedes Kapitel hat Themen', () => {
    expect(themen().length).toBeGreaterThan(20);
    for (const k of KAPITEL) expect(themen().some((t) => t.rolle === k)).toBe(true);
  });

  it('jedes „i“ in der Oberfläche zeigt auf ein Thema', () => {
    const benutzt = dateien(SRC, '.svelte').flatMap((f) =>
      [...readFileSync(f, 'utf8').matchAll(/<Hilfe thema="([^"]+)"/g)].map(
        (m) => [f, m[1]!] as const,
      ),
    );
    expect(benutzt.length).toBeGreaterThan(20);
    for (const [f, id] of benutzt) expect(themaMit(id), `${f}: ${id}`).not.toBeNull();
  });

  it('Links und „… öffnen“ zeigen auf vorhandene Seiten', () => {
    for (const t of themen()) {
      if (t.seite) expect(seiteGibtEs(t.seite.href), `${t.id}: ${t.seite.href}`).toBe(true);
      for (const b of t.bloecke) {
        const zeilen = 'punkte' in b ? b.punkte : [b.inhalt];
        for (const z of zeilen)
          for (const i of z)
            if (i.art === 'link') expect(seiteGibtEs(i.href), `${t.id}: ${i.href}`).toBe(true);
      }
    }
  });

  it('eigene Kapitel zuerst; Lokale Redaktion liest die Redaktion', () => {
    expect(eigeneKapitel(['lokale_redaktion', 'notfall'])).toEqual(['redaktion', 'notfall']);
    const nur = inhalt(['notfall'], false);
    expect(nur.map((k) => k.rolle)).toEqual(['notfall']);
    const alle = inhalt(['notfall'], true);
    expect(alle[0]).toMatchObject({ rolle: 'notfall', eigen: true });
    expect(alle).toHaveLength(KAPITEL.length);
    const z = inhalt(['redaktion'], false)[0]!.gruppen.find((g) => g.name === 'Zeitpläne');
    expect(z?.themen.map((x) => x.id)).toContain('zeitplan.abschaltzeit');
  });

  it('blättert innerhalb eines Kapitels', () => {
    const { vor, nach } = nachbarn('zeitplan.abschaltzeit');
    expect(vor?.id).toBe('zeitplan.eintraege');
    expect(nach?.id).toBe('zeitplan.wiedergabe');
    expect(nachbarn('gibt.es-nicht')).toEqual({ vor: null, nach: null });
  });
});
