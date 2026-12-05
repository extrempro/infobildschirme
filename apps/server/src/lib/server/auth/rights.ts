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
  /** Locations of the role „Bildschirme pflegen“. */
  standorte: string[];
  /** Context for Row Level Security of this request. */
  kontext: DbContext;
}

export function isRolle(value: unknown): value is Rolle {
  return typeof value === 'string' && (ROLLEN as readonly string[]).includes(value);
}

/**
 * Derives the access of a request from the role assignments.
 * „Bildschirme pflegen“ applies per location: it sees and controls the screens there,
 * whatever their area, but gives no access to the contents of an area.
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
  const standorte = [
    ...new Set(
      rollen
        .filter((r) => r.rolle === 'bildschirme_pflegen' && r.standort_id)
        .map((r) => r.standort_id as string),
    ),
  ];
  return {
    rollen: [...rollen],
    voll,
    bereiche,
    auswahl: gueltigeAuswahl,
    standorte,
    kontext: {
      bereiche: gueltigeAuswahl ? [gueltigeAuswahl] : bereiche.map((b) => b.id),
      voll,
      standorte,
    },
  };
}

export type Recht = 'verwaltung' | 'angemeldet' | 'bildschirme';

/** Server-side permission check; the UI only hides what this denies. */
export function darf(zugriff: Zugriff | null | undefined, recht: Recht): boolean {
  if (!zugriff) return false;
  switch (recht) {
    case 'angemeldet':
      return true;
    case 'verwaltung':
      return zugriff.voll;
    case 'bildschirme':
      // See screens: every role with an area or a location.
      return zugriff.voll || zugriff.bereiche.length > 0 || zugriff.standorte.length > 0;
  }
}

/**
 * Commands to a screen (spec 4.2): Verwaltung everywhere, „Bildschirme pflegen“ at its
 * locations. Editorial roles see screens but do not control them.
 */
export function darfSteuern(zugriff: Zugriff, bildschirm: { standort_id: string }): boolean {
  return zugriff.voll || zugriff.standorte.includes(bildschirm.standort_id);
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
