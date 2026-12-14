import type { Rolle } from './auth/rights.ts';
import { ROLLEN_NAMEN } from './auth/rights.ts';
import { thema, type Thema } from '../handbuch/text.ts';

// Handbook in the app (spec 15.5): topics as Markdown files under lib/handbuch/<role>/,
// bundled with the server. Chapters per role; everyone sees their own roles first.

const dateien = import.meta.glob('../handbuch/*/*.md', {
  query: '?raw',
  import: 'default',
  eager: true,
}) as Record<string, string>;

/** Order of the chapters; the local editors read the chapter of the editors. */
export const KAPITEL: readonly Rolle[] = [
  'redaktion',
  'hinweise_schreiben',
  'wegweiser_schalten',
  'notfall',
  'bildschirme_pflegen',
  'verwaltung',
];

const KAPITEL_VON: Partial<Record<Rolle, Rolle>> = { lokale_redaktion: 'redaktion' };

export function themenAus(roh: Record<string, string>): Thema[] {
  const liste = Object.entries(roh)
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([pfad, text]) => {
      const teile = pfad.split('/');
      return thema(text, teile[teile.length - 2]!);
    });
  const ids = new Set<string>();
  for (const t of liste) {
    if (ids.has(t.id)) throw new Error(`Handbuch: Kennung doppelt: ${t.id}`);
    if (!KAPITEL.includes(t.rolle as Rolle))
      throw new Error(`Handbuch: Rolle unbekannt: ${t.rolle}`);
    ids.add(t.id);
  }
  return liste;
}

let cache: Thema[] | null = null;
export function themen(): Thema[] {
  cache ??= themenAus(dateien);
  return cache;
}

export function themaMit(id: string): Thema | null {
  return themen().find((t) => t.id === id) ?? null;
}

/** Chapters of the person's roles (in chapter order). */
export function eigeneKapitel(rollen: readonly Rolle[]): Rolle[] {
  const set = new Set(rollen.map((r) => KAPITEL_VON[r] ?? r));
  return KAPITEL.filter((k) => set.has(k));
}

export interface Kapitel {
  rolle: Rolle;
  name: string;
  eigen: boolean;
  gruppen: { name: string | null; themen: { id: string; titel: string }[] }[];
}

/** Table of contents: own chapters first, then (with `alle`) the others. */
export function inhalt(rollen: readonly Rolle[], alle: boolean): Kapitel[] {
  const eigene = eigeneKapitel(rollen);
  const reihe = [...eigene, ...(alle ? KAPITEL.filter((k) => !eigene.includes(k)) : [])];
  return reihe.map((rolle) => {
    const gruppen: Kapitel['gruppen'] = [];
    for (const t of themen().filter((x) => x.rolle === rolle)) {
      const letzte = gruppen[gruppen.length - 1];
      const eintrag = { id: t.id, titel: t.titel };
      if (letzte && letzte.name === t.gruppe) letzte.themen.push(eintrag);
      else gruppen.push({ name: t.gruppe, themen: [eintrag] });
    }
    return { rolle, name: ROLLEN_NAMEN[rolle], eigen: eigene.includes(rolle), gruppen };
  });
}

/** Previous and next topic in the same chapter. */
export function nachbarn(id: string): { vor: Thema | null; nach: Thema | null } {
  const t = themaMit(id);
  if (!t) return { vor: null, nach: null };
  const k = themen().filter((x) => x.rolle === t.rolle);
  const i = k.findIndex((x) => x.id === id);
  return { vor: k[i - 1] ?? null, nach: k[i + 1] ?? null };
}
