// Spacing only from the design tokens (CLAUDE.md, „Gestaltung“; 0.133.7): padding, margin and gap
// take `var(--space-*)` (or another custom property set from tokens), 0, auto or calc() of those.
// Allowed without a token: hairlines of 1–2 px (optical alignment next to borders) and
// percentages (safety margin of the screen previews, spec „Bildschirm“). Everything else stands in
// AUSNAHMEN with its reason – a new value needs a token or a reason here.
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join, relative } from 'node:path';
import { describe, expect, it } from 'vitest';

const SRC = join(import.meta.dirname, '..');

/** `datei: deklaration` → reason. */
const AUSNAHMEN: Record<string, string> = {
  // taken 1:1 from the design system (Design-Bausteine, bundle.css); change it there first
  'lib/styles/components.css: padding: var(--space-1) 10px': 'Chip wie in den Design-Bausteinen',
  'lib/styles/components.css: gap: 6px': 'Chip und Feld wie in den Design-Bausteinen',
  'lib/styles/components.css: padding: 3px var(--space-2)':
    'Kind-Chip wie in den Design-Bausteinen',
  'lib/styles/components.css: padding: 36px 40px 40px': 'Anmeldeseite wie in den Design-Bausteinen',
  'lib/styles/components.css: margin: 28px 0': 'Anmeldeseite wie in den Design-Bausteinen',
  'lib/styles/components.css: padding: 40px var(--space-6) 28px':
    'Anmeldeseite wie in den Design-Bausteinen',
  'lib/styles/components.css: gap: 10px': 'Anmeldeseite wie in den Design-Bausteinen',
  'lib/styles/components.css: margin-top: 14px': 'Anmeldeseite wie in den Design-Bausteinen',
  'lib/styles/components.css: margin: 28px 0 0': 'Anmeldeseite wie in den Design-Bausteinen',
  'lib/styles/components.css: margin: 10px 0 0': 'Anmeldeseite wie in den Design-Bausteinen',
  'lib/styles/components.css: margin: 22px 0 0': 'Anmeldeseite wie in den Design-Bausteinen',
  'lib/components/Format.svelte: padding: 0 var(--space-2) 0 6px':
    'Format-Chip wie der Chip der Design-Bausteine',
  // relative to the font: keys in running text
  'lib/components/HandbuchText.svelte: padding: 0 0.25em': 'Tasten im Fließtext, an der Schrift',
  'lib/components/HandbuchText.svelte: padding-left: 1.4em': 'Einzug der Listen, an der Schrift',
  // centres a 10 px point on its position
  'lib/components/Verlauf.svelte: margin: -5px 0 0 -5px': 'Punkt mittig auf der Kurve',
};

function dateien(dir: string): string[] {
  return readdirSync(dir).flatMap((n) => {
    const p = join(dir, n);
    if (statSync(p).isDirectory()) return dateien(p);
    return p.endsWith('.svelte') || p.endsWith('.css') ? [p] : [];
  });
}

/** Splits a value into its parts, keeping calc(…) and var(…) together. */
function teile(wert: string): string[] {
  const out: string[] = [];
  let tiefe = 0;
  let akt = '';
  for (const c of wert) {
    if (c === '(') tiefe++;
    if (c === ')') tiefe--;
    if (c === ' ' && tiefe === 0) {
      if (akt) out.push(akt);
      akt = '';
    } else akt += c;
  }
  if (akt) out.push(akt);
  return out;
}

/** calc() of custom properties and plain numbers, checked token by token (no backtracking). */
function calcErlaubt(teil: string): boolean {
  if (!teil.startsWith('calc(') || !teil.endsWith(')')) return false;
  return teil
    .slice(5, -1)
    .split(/[\s+*/]+/)
    .filter(Boolean)
    .every((t) => /^-?var\(--[a-z0-9-]+\)$/.test(t) || /^-?\d+$/.test(t) || t === '-');
}

function erlaubt(teil: string): boolean {
  return (
    /^(0|auto|inherit)$/.test(teil) ||
    /^-?var\(--[a-z0-9-]+\)$/.test(teil) ||
    calcErlaubt(teil) ||
    /^-?[12]px$/.test(teil) ||
    /^\d+(?:\.\d+)?%$/.test(teil)
  );
}

describe('Abstände nur aus den Design-Tokens', () => {
  it('padding, margin und gap nutzen Tokens oder eine begründete Ausnahme', () => {
    const treffer: string[] = [];
    const genutzt = new Set<string>();
    for (const p of dateien(SRC)) {
      const datei = relative(SRC, p).replaceAll('\\', '/');
      readFileSync(p, 'utf8')
        .split('\n')
        .forEach((zeile, i) => {
          const m =
            /^\s*((?:padding|margin|gap|row-gap|column-gap)(?:-[a-z]+)?):\s*([^;{}]+);/.exec(zeile);
          if (!m) return;
          const deklaration = `${m[1]}: ${m[2]!.trim()}`;
          const schluessel = `${datei}: ${deklaration}`;
          if (teile(m[2]!.trim()).every(erlaubt)) return;
          if (schluessel in AUSNAHMEN) {
            genutzt.add(schluessel);
            return;
          }
          treffer.push(`${datei}:${i + 1}: ${deklaration}`);
        });
    }
    expect(treffer).toEqual([]);
    // no stale exceptions
    expect(Object.keys(AUSNAHMEN).filter((k) => !genutzt.has(k))).toEqual([]);
  });
});
