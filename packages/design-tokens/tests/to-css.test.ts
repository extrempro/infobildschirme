import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { tokensToCss, type Tokens } from '../src/to-css.ts';

const real = JSON.parse(readFileSync(new URL('../tokens.json', import.meta.url), 'utf8')) as Tokens;

function minimal(): Tokens {
  return {
    color: { tokens: [{ name: 'ink', value: '#111111' }] },
    type: {
      families: { sans: 'Inter, sans-serif' },
      groups: [
        {
          name: 'Verwaltung',
          styles: [
            { name: 'body', family: 'sans', fontSize: '15px', lineHeight: '22px', fontWeight: 400 },
          ],
        },
      ],
    },
    spacing: { tokens: [{ name: 'space-1', value: '4px' }] },
    radius: { tokens: [] },
    size: { tokens: [] },
    shadow: { tokens: [] },
  };
}

describe('tokensToCss', () => {
  it('erzeugt Variablen mit den Namen der Design-Bausteine', () => {
    const css = tokensToCss(minimal());
    expect(css).toContain('--ink: #111111;');
    expect(css).toContain('--font-sans: Inter, sans-serif;');
    expect(css).toContain('--type-body-family: var(--font-sans);');
    expect(css).toContain('--type-body-size: 15px;');
    expect(css).toContain('--type-body-weight: 400;');
    expect(css).toContain('--space-1: 4px;');
    expect(css.startsWith('/* Generiert')).toBe(true);
  });

  it('übernimmt alle Tokens aus tokens.json', () => {
    const css = tokensToCss(real);
    for (const t of real.color.tokens) expect(css).toContain(`--${t.name}: ${t.value};`);
    for (const t of real.spacing.tokens) expect(css).toContain(`--${t.name}: ${t.value};`);
    expect(css).toContain('--size-touch: 44px;');
  });

  it('lehnt doppelte Namen ab', () => {
    const t = minimal();
    t.color.tokens.push({ name: 'ink', value: '#000000' });
    expect(() => tokensToCss(t)).toThrow(/doppelt/);
  });

  it('lehnt Werte ab, die aus der Deklaration ausbrechen', () => {
    const t = minimal();
    t.color.tokens[0]!.value = 'red; } body { display: none';
    expect(() => tokensToCss(t)).toThrow(/Ungültiger Wert/);
  });

  it('lehnt ungültige Namen ab', () => {
    const t = minimal();
    t.color.tokens[0]!.name = 'Ink Color';
    expect(() => tokensToCss(t)).toThrow(/Ungültiger Token-Name/);
  });

  it('nimmt die Schriftfamilie der Gruppe, wenn der Stil keine hat', () => {
    const t = minimal();
    t.type.groups[0]!.family = 'sans';
    delete t.type.groups[0]!.styles[0]!.family;
    expect(tokensToCss(t)).toContain('--type-body-family: var(--font-sans);');
  });

  it('lehnt unbekannte Schriftfamilien ab', () => {
    const t = minimal();
    t.type.groups[0]!.styles[0]!.family = 'serif';
    expect(() => tokensToCss(t)).toThrow(/Unbekannte Schriftfamilie/);
  });
});
