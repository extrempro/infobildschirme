// Own fonts of the look (decision 12/2026): files from the manifest, loaded with the
// FontFace API (the CSP allows fonts from the own origin, no inline styles) and handed to the
// templates as CSS variables. Without one the token fonts apply.
import type { Manifest } from '@infobildschirme/manifest';
import { medienUrl } from './wiedergabe.ts';

const VARIABLE = { titel: '--fokus-schrift-titel', text: '--fokus-schrift-text' } as const;
const FAMILIE = { titel: 'Hausschrift Titel', text: 'Hausschrift Text' } as const;
const RUECKFALL = {
  titel: 'var(--type-screen-title-family)',
  text: 'var(--type-screen-body-family)',
} as const;

const geladen = new Map<string, FontFace>();

/** CSS value for a font: own family first, the token family as fallback. */
export function familie(art: keyof typeof FAMILIE, sha: string | null): string | null {
  return sha ? `"${FAMILIE[art]} ${sha.slice(0, 8)}", ${RUECKFALL[art]}` : null;
}

/** Sets the fonts of the manifest; unchanged ones are not loaded again. */
export async function schriftenSetzen(
  m: Manifest | null,
  wurzel: HTMLElement = document.documentElement,
): Promise<void> {
  const s = m?.darstellung?.schriften ?? { titel: null, text: null };
  for (const art of ['titel', 'text'] as const) {
    const sha = s[art];
    const wert = familie(art, sha);
    if (!sha || !wert) {
      wurzel.style.removeProperty(VARIABLE[art]);
      continue;
    }
    if (!geladen.has(sha)) {
      const face = new FontFace(`${FAMILIE[art]} ${sha.slice(0, 8)}`, `url(${medienUrl(sha)})`);
      try {
        await face.load();
        document.fonts.add(face);
        geladen.set(sha, face);
      } catch {
        // unreadable file: keep the token font
        wurzel.style.removeProperty(VARIABLE[art]);
        continue;
      }
    }
    wurzel.style.setProperty(VARIABLE[art], wert);
  }
}
