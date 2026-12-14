// Links (12/2026): names in table rows are object links without underline, and actions
// („… anlegen“, „… hochladen“, „… verwalten“, „Herunterladen“) are buttons, not text links.
// Links in running text keep the fine underline of the base style.
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';

function dateien(dir: string): string[] {
  return readdirSync(dir).flatMap((n) => {
    const p = join(dir, n);
    return statSync(p).isDirectory() ? dateien(p) : p.endsWith('.svelte') ? [p] : [];
  });
}

/** The source without one kind of block (`script`, `style`), cut by position. */
function ohne(s: string, tag: string): string {
  let rest = '';
  let i = 0;
  for (;;) {
    const a = s.indexOf(`<${tag}`, i);
    if (a < 0) return rest + s.slice(i);
    rest += s.slice(i, a);
    const e = s.indexOf(`</${tag}>`, a);
    i = e < 0 ? s.length : e + tag.length + 3;
  }
}

/** Template of a component: without script and style. */
const markup = (s: string) => ohne(ohne(s, 'script'), 'style');

const links = (s: string) =>
  [...markup(s).matchAll(/<a\b([^>]*)>([\s\S]*?)<\/a>/g)].map((m) => ({
    attrs: m[1]!,
    text: m[2]!
      .replace(/<[^>]+>/g, ' ')
      .replace(/\s+/g, ' ')
      .trim(),
    vorher: markup(s).slice(0, m.index),
  }));

const alle = dateien(join(import.meta.dirname, '..')).map((p) => ({
  p,
  links: links(readFileSync(p, 'utf8')),
}));

describe('Links', () => {
  it('der Name in einer Tabellenzeile ist ein Objekt-Link', () => {
    const treffer = alle.flatMap(({ p, links }) =>
      links
        .filter((l) => /<th scope="row"[^>]*>\s*$/.test(l.vorher))
        .filter((l) => !/sg-link--objekt|sg-btn/.test(l.attrs))
        .map((l) => `${p}: ${l.text}`),
    );
    expect(treffer).toEqual([]);
  });

  it('Aktionen sind Knöpfe, keine Textlinks', () => {
    const treffer = alle.flatMap(({ p, links }) =>
      links
        .filter((l) => /(anlegen|hochladen|Herunterladen|koppeln)$/.test(l.text))
        .filter((l) => !/sg-btn|sg-link--mehr|sg-nav|sg-subnav|leiste__eintrag/.test(l.attrs))
        .map((l) => `${p}: ${l.text}`),
    );
    expect(treffer).toEqual([]);
  });
});
