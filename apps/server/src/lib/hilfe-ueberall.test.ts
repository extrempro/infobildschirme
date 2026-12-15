// Every page with a heading has its „i“ (CLAUDE.md, 0.111.0): help that is missing on new pages
// is easily forgotten. Pages without help are listed here on purpose.
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join, relative } from 'node:path';
import { describe, expect, it } from 'vitest';

const ROUTES = join(import.meta.dirname, '..', 'routes');

/** Pages that deliberately have no „i“: own account, the handbook itself, full-screen view. */
const OHNE_HILFE = [
  '(app)/konto/+page.svelte',
  '(app)/handbuch/[thema]/+page.svelte',
  '(app)/bildschirme/[id]/gross/+page.svelte',
];

function seiten(dir: string): string[] {
  return readdirSync(dir).flatMap((n) => {
    const p = join(dir, n);
    return statSync(p).isDirectory() ? seiten(p) : n === '+page.svelte' ? [p] : [];
  });
}

describe('Hilfe („i“) auf jeder Seite', () => {
  it('jede Seite der App mit <h1> hat ein <Hilfe>', () => {
    const fehlt = seiten(join(ROUTES, '(app)'))
      .map((p) => [relative(ROUTES, p), readFileSync(p, 'utf8')] as const)
      .filter(([, s]) => /<h1[\s>]/.test(s) && !s.includes('<Hilfe'))
      .map(([r]) => r)
      .filter((r) => !OHNE_HILFE.includes(r));
    expect(fehlt).toEqual([]);
  });
  it('die Ausnahmen gibt es noch (sonst Liste kürzen)', () => {
    for (const r of OHNE_HILFE) expect(statSync(join(ROUTES, r)).isFile()).toBe(true);
  });
});
