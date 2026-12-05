// Turns tokens.json (design system export) into CSS custom properties.
// Variable names match the design system bundle: --ink, --space-3, --font-sans, ...

export interface NamedToken {
  name: string;
  value: string;
  usage?: string;
}

export interface TypeStyle {
  name: string;
  /** Falls not set, the group's family applies. */
  family?: string;
  fontSize: string;
  lineHeight: string;
  fontWeight: number;
}

export interface Tokens {
  color: { tokens: NamedToken[] };
  type: {
    families: Record<string, string>;
    groups: { name: string; family?: string; styles: TypeStyle[] }[];
  };
  spacing: { tokens: NamedToken[] };
  radius: { tokens: NamedToken[] };
  size: { tokens: NamedToken[] };
  shadow: { tokens: NamedToken[] };
}

const NAME = /^[a-z][a-z0-9-]*$/;
// Plain CSS values only; anything that could close the declaration or the block is rejected.
const UNSAFE_VALUE = /[;{}<>]|\/\*/;

function decl(name: string, value: string): string {
  if (!NAME.test(name)) throw new Error(`Ungültiger Token-Name: ${name}`);
  if (UNSAFE_VALUE.test(value)) throw new Error(`Ungültiger Wert für ${name}`);
  return `  --${name}: ${value};`;
}

export function tokensToCss(tokens: Tokens): string {
  const lines: string[] = [];
  const seen = new Set<string>();
  const add = (name: string, value: string) => {
    if (seen.has(name)) throw new Error(`Token doppelt: ${name}`);
    seen.add(name);
    lines.push(decl(name, value));
  };

  for (const t of tokens.color.tokens) add(t.name, t.value);
  for (const [family, stack] of Object.entries(tokens.type.families)) add(`font-${family}`, stack);
  for (const group of tokens.type.groups) {
    for (const s of group.styles) {
      const family = s.family ?? group.family;
      if (!family || !(family in tokens.type.families)) {
        throw new Error(`Unbekannte Schriftfamilie ${family ?? '(keine)'} in ${s.name}`);
      }
      add(`type-${s.name}-family`, `var(--font-${family})`);
      add(`type-${s.name}-size`, s.fontSize);
      add(`type-${s.name}-line`, s.lineHeight);
      add(`type-${s.name}-weight`, String(s.fontWeight));
    }
  }
  for (const list of [tokens.spacing, tokens.radius, tokens.size, tokens.shadow]) {
    for (const t of list.tokens) add(t.name, t.value);
  }

  return `/* Generiert aus tokens.json – nicht von Hand ändern. */\n:root {\n${lines.join('\n')}\n}\n`;
}
