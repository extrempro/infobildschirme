// Link targets (12/2026): every fixed internal path in pages, components, menu, server code
// and handbook must lead to an existing page or endpoint. Template parts (`${…}`) count as
// one path segment when it follows „/“, so `/bildschirme/${id}` matches `/bildschirme/[id]`.
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join, relative, sep } from 'node:path';
import { describe, expect, it } from 'vitest';

const SRC = join(import.meta.dirname, '..');
const ROUTEN = join(SRC, 'routes');

function alle(dir: string): string[] {
  return readdirSync(dir).flatMap((n) => {
    const p = join(dir, n);
    return statSync(p).isDirectory() ? alle(p) : [p];
  });
}

/** Segments of every folder with a page or endpoint; groups like `(app)` drop out. */
function routen(): string[][] {
  const ordner = new Set(
    alle(ROUTEN)
      .filter((p) => /[\\/]\+(page\.svelte|page\.server\.ts|server\.ts)$/.test(p))
      .map((p) => relative(ROUTEN, join(p, '..'))),
  );
  return [...ordner].map((o) => o.split(sep).filter((x) => x && !/^\(.*\)$/.test(x)));
}

/** Whether a path fits a route: fixed segments equal, `[x]` one segment, `[[x]]` none or
 * one, `[...x]` the rest. */
function passt(route: string[], teile: string[]): boolean {
  const [r, ...rRest] = route;
  if (r === undefined) return teile.length === 0;
  if (r.startsWith('[...')) return true;
  if (r.startsWith('[['))
    return passt(rRest, teile) || (teile.length > 0 && passt(rRest, teile.slice(1)));
  if (teile.length === 0) return false;
  if (r.startsWith('[') || r === teile[0]) return passt(rRest, teile.slice(1));
  return false;
}

const ZIEL =
  /(?:href=|goto\(|redirect\(\s*30\d\s*,\s*|href:\s*|\]\()\s*\{?\s*["'`](\/[a-z][^"'`\s)<>]*)/g;

/** Fixed internal paths with the file they come from. */
function ziele(): [string, string][] {
  const quellen = alle(SRC).filter((p) => /\.(svelte|ts|md)$/.test(p) && !p.endsWith('.test.ts'));
  const raus: [string, string][] = [];
  for (const datei of quellen) {
    for (const m of readFileSync(datei, 'utf8').matchAll(ZIEL)) {
      // a template part after „/“ is one segment; glued to a segment it is a query or anchor
      const pfad = m[1]!
        .replace(/\/\$\{[^}]*\}?/g, '/X')
        .replace(/\$\{.*$/, '')
        .split(/[?#]/)[0]!;
      raus.push([pfad || '/', relative(SRC, datei)]);
    }
  }
  return raus;
}

describe('Link-Ziele', () => {
  const alleRouten = routen();
  const gefunden = ziele();
  const gibt = (pfad: string) => {
    const teile = pfad.split('/').filter(Boolean);
    return alleRouten.some((r) => passt(r, teile));
  };

  it('findet Seiten und Links (Prüfung selbst greift)', () => {
    expect(gibt('/verwaltung/datensicherung')).toBe(true);
    expect(gibt('/bildschirme/abc')).toBe(true);
    expect(gibt('/')).toBe(true);
    expect(gibt('/verwaltung/sicherung')).toBe(false);
    expect(gefunden.length).toBeGreaterThan(100);
  });

  it('jedes feste Ziel führt zu einer vorhandenen Seite', () => {
    const kaputt = gefunden
      .filter(([pfad]) => !gibt(pfad))
      .map(([pfad, datei]) => `${pfad} in ${datei}`);
    expect(kaputt).toEqual([]);
  });
});
