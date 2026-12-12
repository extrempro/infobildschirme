// The CSP („style-src 'self'“) drops inline style attributes from server-rendered HTML, so a
// position set with `style={…}` is lost after a hard reload (0.73.0: timelines). Run-time
// styles go through the actions in lib/lage.ts; this guards against new ones.
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';

function dateien(dir: string): string[] {
  return readdirSync(dir).flatMap((n) => {
    const p = join(dir, n);
    return statSync(p).isDirectory() ? dateien(p) : p.endsWith('.svelte') ? [p] : [];
  });
}

describe('keine Inline-Styles im Markup', () => {
  it('kein style-Attribut und keine style:-Direktive', () => {
    const treffer = dateien(join(import.meta.dirname, '..')).flatMap((p) =>
      readFileSync(p, 'utf8')
        .split('\n')
        .map((z, i) => [z, i + 1] as const)
        .filter(([z]) => /\sstyle=|\sstyle:[a-z-]+[=\s>]/.test(z))
        .map(([, i]) => `${p}:${i}`),
    );
    expect(treffer).toEqual([]);
  });
});
