// Screen format as icon and word (from 0.87.0, decision 12/2026): one icon pair for the whole
// administration; short words next to it, the full name for screen readers and tooltips. In
// sentences the word stays without an icon.
import type { IconName } from './icons.ts';

export type FormatArt = 'quer' | 'hoch' | 'beides';

export const FORMAT_WORT: Record<FormatArt, string> = {
  quer: 'Quer',
  hoch: 'Hoch',
  beides: 'Quer und hoch',
};
export const FORMAT_NAME: Record<FormatArt, string> = {
  quer: 'Querformat',
  hoch: 'Hochformat',
  beides: 'Quer- und Hochformat',
};
export const FORMAT_ICON: Record<FormatArt, IconName> = {
  quer: 'formatquer',
  hoch: 'formathoch',
  beides: 'formatbeides',
};

/** Format of a medium from its versions (both, one or none). */
export function formatAus(quer: boolean, hoch: boolean): FormatArt | null {
  return quer && hoch ? 'beides' : quer ? 'quer' : hoch ? 'hoch' : null;
}
