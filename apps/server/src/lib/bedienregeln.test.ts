// Rules of the admin UI that a page can break by accident (usability review 12/2026).
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';

const routen = join(import.meta.dirname, '..', 'routes');
function seiten(o: string): string[] {
  return readdirSync(o).flatMap((n) => {
    const p = join(o, n);
    return statSync(p).isDirectory() ? seiten(p) : n === '+page.svelte' ? [p] : [];
  });
}
const alle = seiten(routen).map((p) => ({ p: p.slice(routen.length), s: readFileSync(p, 'utf8') }));

describe('Bedienregeln', () => {
  it('Knöpfe, die Links sind, haben keine Unterstreichung', () => {
    const css = readFileSync(join(import.meta.dirname, 'styles', 'components.css'), 'utf8');
    const block = /\n\.sg-btn \{([^}]*)\}/.exec(css)?.[1] ?? '';
    expect(block).toMatch(/text-decoration:\s*none/);
  });

  it('der Hauptknopf einer Seite steht in der Titelzeile, nicht unter dem Text', () => {
    const falsch = alle.filter(({ s }) =>
      /<p class="abstand">\s*<a class="sg-btn sg-btn--primary"/.test(s),
    );
    expect(falsch.map((f) => f.p)).toEqual([]);
  });

  it('leere Hauptlisten sagen mit <Leer>, was fehlt (mit Aktion, wo erlaubt)', () => {
    const roh = alle.filter(({ s }) =>
      /sg-notice--info"><span>Noch keine (Playlists|Seiten|Wegweiser|Kampagnen|Fußleisten|Gruppen|Standorte|Vorlagen)\./.test(
        s,
      ),
    );
    expect(roh.map((f) => f.p)).toEqual([]);
  });
});
