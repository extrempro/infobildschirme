import type { DbContext } from '../db/context.ts';

export const ROLLEN = [
  'verwaltung',
  'bildschirme_pflegen',
  'redaktion',
  'notfall',
  'lokale_redaktion',
] as const;
export type Rolle = (typeof ROLLEN)[number];

/** Roles that apply to one area (spec 4.2). */
export const BEREICHS_ROLLEN = ['redaktion', 'notfall', 'lokale_redaktion'] as const;
export type BereichsRolle = (typeof BEREICHS_ROLLEN)[number];

export const ROLLEN_NAMEN: Record<Rolle, string> = {
  verwaltung: 'Verwaltung (IT)',
  bildschirme_pflegen: 'Bildschirme pflegen',
  redaktion: 'Redaktion',
  notfall: 'Notfall auslösen',
  lokale_redaktion: 'Lokale Redaktion',
};

export interface RollenZuweisung {
  rolle: Rolle;
  bereich_id: string | null;
  standort_id: string | null;
}

export interface Bereich {
  id: string;
  kuerzel: string;
  name: string;
}

export interface Zugriff {
  rollen: RollenZuweisung[];
  /** Role Verwaltung (IT): everything, all areas. */
  voll: boolean;
  /** Areas the person may work in. */
  bereiche: Bereich[];
  /** Area chosen in the header; null = all permitted areas. */
  auswahl: string | null;
  /** Context for Row Level Security of this request. */
  kontext: DbContext;
}

export function isRolle(value: unknown): value is Rolle {
  return typeof value === 'string' && (ROLLEN as readonly string[]).includes(value);
}

/**
 * Derives the access of a request from the role assignments.
 * „Bildschirme pflegen“ applies per location and gives no area access by itself;
 * the location filter follows with the screens (stage 1, phase 3).
 */
export function computeAccess(
  rollen: readonly RollenZuweisung[],
  alleBereiche: readonly Bereich[],
  auswahl: string | null,
): Zugriff {
  const voll = rollen.some((r) => r.rolle === 'verwaltung');
  const ids = new Set(
    rollen
      .filter((r) => (BEREICHS_ROLLEN as readonly string[]).includes(r.rolle) && r.bereich_id)
      .map((r) => r.bereich_id as string),
  );
  const bereiche = voll ? [...alleBereiche] : alleBereiche.filter((b) => ids.has(b.id));
  const gueltigeAuswahl = auswahl && bereiche.some((b) => b.id === auswahl) ? auswahl : null;
  return {
    rollen: [...rollen],
    voll,
    bereiche,
    auswahl: gueltigeAuswahl,
    kontext: {
      bereiche: gueltigeAuswahl ? [gueltigeAuswahl] : bereiche.map((b) => b.id),
      voll,
    },
  };
}

export type Recht = 'verwaltung' | 'angemeldet';

/** Server-side permission check; the UI only hides what this denies. */
export function darf(zugriff: Zugriff | null | undefined, recht: Recht): boolean {
  if (!zugriff) return false;
  switch (recht) {
    case 'angemeldet':
      return true;
    case 'verwaltung':
      return zugriff.voll;
  }
}

/** Human-readable role with its scope, e.g. „Redaktion · Öffentlich“. */
export function rolleText(
  r: RollenZuweisung,
  bereiche: readonly Bereich[],
  standorte: readonly { id: string; name: string }[] = [],
): string {
  const name = ROLLEN_NAMEN[r.rolle];
  if (r.bereich_id) {
    const b = bereiche.find((x) => x.id === r.bereich_id);
    return `${name} · ${b?.name ?? 'unbekannter Bereich'}`;
  }
  if (r.standort_id) {
    const s = standorte.find((x) => x.id === r.standort_id);
    return `${name} · ${s?.name ?? 'unbekannter Standort'}`;
  }
  return name;
}
