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

/** Template of a component: without script and style. */
const markup = (s: string) =>
  s.replace(/<script[\s\S]*?<\/script>/g, '').replace(/<style[\s\S]*?<\/style>/g, '');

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
