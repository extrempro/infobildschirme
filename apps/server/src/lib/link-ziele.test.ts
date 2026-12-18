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

/** One pattern per folder with a page or endpoint; groups like `(app)` drop out. */
function routenMuster(): RegExp[] {
  const ordner = new Set(
    alle(ROUTEN)
      .filter((p) => /[\\/]\+(page\.svelte|page\.server\.ts|server\.ts)$/.test(p))
      .map((p) => relative(ROUTEN, join(p, '..'))),
  );
  return [...ordner].map((o) => {
    let rx = '';
    for (const s of o.split(sep).filter((x) => x && !/^\(.*\)$/.test(x))) {
      if (s.startsWith('[...')) rx += '(?:/.*)?';
      else if (s.startsWith('[[')) rx += '(?:/[^/]+)?';
      else if (s.startsWith('[')) rx += '/[^/]+';
      else rx += '/' + s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    }
    return new RegExp(`^${rx || ''}/?$`);
  });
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
  const muster = routenMuster();
  const gefunden = ziele();

  it('findet Seiten und Links (Prüfung selbst greift)', () => {
    expect(muster.some((r) => r.test('/verwaltung/datensicherung'))).toBe(true);
    expect(muster.some((r) => r.test('/bildschirme/abc'))).toBe(true);
    expect(muster.some((r) => r.test('/verwaltung/sicherung'))).toBe(false);
    expect(gefunden.length).toBeGreaterThan(100);
  });

  it('jedes feste Ziel führt zu einer vorhandenen Seite', () => {
    const kaputt = gefunden
      .filter(([pfad]) => !muster.some((r) => r.test(pfad)))
      .map(([pfad, datei]) => `${pfad} in ${datei}`);
    expect(kaputt).toEqual([]);
  });
});
