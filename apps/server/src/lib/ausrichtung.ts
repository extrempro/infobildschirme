// Choices for the alignment of text zones and notes and the arrangement of the foot strip
// (from 0.86.0). Values as in the manifest.
import type { IconName } from './icons.ts';

type Option = { wert: string; text: string; icon: IconName };

export const QUER_OPTIONEN: readonly Option[] = [
  { wert: 'links', text: 'Links', icon: 'alignleft' },
  { wert: 'mitte', text: 'Mitte', icon: 'aligncenter' },
  { wert: 'rechts', text: 'Rechts', icon: 'alignright' },
];
export const SENKRECHT_OPTIONEN: readonly Option[] = [
  { wert: 'oben', text: 'Oben', icon: 'aligntop' },
  { wert: 'mitte', text: 'Mitte', icon: 'alignmiddle' },
  { wert: 'unten', text: 'Unten', icon: 'alignbottom' },
];
export const VERTEILUNG_OPTIONEN: readonly Option[] = [
  { wert: 'links', text: 'Links', icon: 'alignleft' },
  { wert: 'mitte', text: 'Mitte', icon: 'aligncenter' },
  { wert: 'rechts', text: 'Rechts', icon: 'alignright' },
  { wert: 'verteilt', text: 'Verteilt', icon: 'aligndistribute' },
];
