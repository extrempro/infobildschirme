import type { DbContext } from '../db/context.ts';

export const ROLLEN = [
  'verwaltung',
  'bildschirme_pflegen',
  'redaktion',
  'notfall',
  'lokale_redaktion',
  'wegweiser_schalten',
  'hinweise_schreiben',
] as const;
export type Rolle = (typeof ROLLEN)[number];

/** Roles that apply to one area (spec 4.2). */
export const BEREICHS_ROLLEN = [
  'redaktion',
  'notfall',
  'lokale_redaktion',
  'wegweiser_schalten',
  'hinweise_schreiben',
] as const;
export type BereichsRolle = (typeof BEREICHS_ROLLEN)[number];

export const ROLLEN_NAMEN: Record<Rolle, string> = {
  verwaltung: 'Verwaltung (IT)',
  bildschirme_pflegen: 'Bildschirme pflegen',
  redaktion: 'Redaktion',
  notfall: 'Notfall auslösen',
  lokale_redaktion: 'Lokale Redaktion',
  wegweiser_schalten: 'Wegweiser schalten',
  hinweise_schreiben: 'Hinweise schreiben',
};

export interface RollenZuweisung {
  rolle: Rolle;
  bereich_id: string | null;
  standort_id: string | null;
}

/** Functions an area can have besides media and playlists (per area). */
export const FUNKTIONEN = [
  'seiten',
  'wegweiser',
  'kampagnen',
  'fokus',
  'auswahl',
  'monat',
  'hinweise',
  'notfall',
] as const;
export type Funktion = (typeof FUNKTIONEN)[number];

export interface Bereich {
  id: string;
  kuerzel: string;
  name: string;
  /** Functions switched on for the area (Verwaltung › Bereiche). */
  funktionen: readonly string[];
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
  /**
   * Areas of the role „Wegweiser schalten“. Not in `bereiche`: the role sees
   * nothing but the wayfinding views there (own database context, see schaltKontext).
   */
  schalten: Bereich[];
  /** Areas of the role „Hinweise schreiben“, like `schalten`. */
  hinweise: Bereich[];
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
      .filter(
        (r) =>
          (BEREICHS_ROLLEN as readonly string[]).includes(r.rolle) &&
          r.rolle !== 'wegweiser_schalten' &&
          r.rolle !== 'hinweise_schreiben' &&
          r.bereich_id,
      )
      .map((r) => r.bereich_id as string),
  );
  const hinweisIds = new Set(
    rollen
      .filter((r) => r.rolle === 'hinweise_schreiben' && r.bereich_id)
      .map((r) => r.bereich_id as string),
  );
  const schaltIds = new Set(
    rollen
      .filter((r) => r.rolle === 'wegweiser_schalten' && r.bereich_id)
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
    schalten: voll ? [] : alleBereiche.filter((b) => schaltIds.has(b.id)),
    hinweise: voll ? [] : alleBereiche.filter((b) => hinweisIds.has(b.id)),
    kontext: {
      bereiche: gueltigeAuswahl ? [gueltigeAuswahl] : bereiche.map((b) => b.id),
      voll,
      standorte,
    },
  };
}

export type Recht =
  'verwaltung' | 'angemeldet' | 'bildschirme' | 'inhalte' | 'notfall' | 'wegweiser' | 'hinweise';

/** Roles that edit contents of an area (spec 4.2). */
export const REDAKTIONS_ROLLEN = ['redaktion', 'lokale_redaktion'] as const;

/**
 * Areas whose contents (media, playlists, schedules) the person may edit, limited to the
 * area chosen in the header. „Notfall auslösen“ and „Bildschirme pflegen“ give no access.
 */
export function inhaltsBereiche(zugriff: Zugriff): string[] {
  if (zugriff.voll) return [...zugriff.kontext.bereiche];
  const eigene = new Set(
    zugriff.rollen
      .filter((r) => (REDAKTIONS_ROLLEN as readonly string[]).includes(r.rolle) && r.bereich_id)
      .map((r) => r.bereich_id as string),
  );
  return zugriff.kontext.bereiche.filter((b) => eigene.has(b));
}

/** Content areas (see inhaltsBereiche) that have a function switched on. */
export function bereicheMit(zugriff: Zugriff, f: Funktion): string[] {
  const mit = new Set(zugriff.bereiche.filter((b) => b.funktionen.includes(f)).map((b) => b.id));
  return inhaltsBereiche(zugriff).filter((id) => mit.has(id));
}

/** Whether the area has the function (unknown areas: no). */
export function hatFunktion(zugriff: Zugriff, bereichId: string, f: Funktion): boolean {
  return zugriff.bereiche.some((b) => b.id === bereichId && b.funktionen.includes(f));
}

/**
 * Areas in which the person may end an emergency (IT: all; else role „Notfall“) – also where
 * the function was switched off since, so a running one can always be ended.
 */
export function notfallBeendenBereiche(zugriff: Zugriff): string[] {
  if (zugriff.voll) return zugriff.bereiche.map((b) => b.id);
  const eigene = new Set(
    zugriff.rollen.filter((r) => r.rolle === 'notfall' && r.bereich_id).map((r) => r.bereich_id),
  );
  return zugriff.bereiche.filter((b) => eigene.has(b.id)).map((b) => b.id);
}

/** Areas in which the person may trigger an emergency: as above, with the function „Notfall“. */
export function notfallBereiche(zugriff: Zugriff): string[] {
  const mit = new Set(
    zugriff.bereiche.filter((b) => b.funktionen.includes('notfall')).map((b) => b.id),
  );
  return notfallBeendenBereiche(zugriff).filter((id) => mit.has(id));
}

/**
 * Areas of the role „Wegweiser schalten“ with the function „Wegweiser“, limited
 * to the area chosen in the header – without those the person edits anyway.
 */
export function schaltBereiche(zugriff: Zugriff): string[] {
  if (zugriff.voll || zugriff.auswahl) return [];
  const redaktion = new Set(inhaltsBereiche(zugriff));
  return zugriff.schalten
    .filter((b) => b.funktionen.includes('wegweiser') && !redaktion.has(b.id))
    .map((b) => b.id);
}

/**
 * Areas of the role „Hinweise schreiben“ with the function „Hinweise“, without
 * those the person edits anyway; none while an area is chosen in the header.
 */
export function hinweisBereiche(zugriff: Zugriff): string[] {
  if (zugriff.voll || zugriff.auswahl) return [];
  const redaktion = new Set(inhaltsBereiche(zugriff));
  return zugriff.hinweise
    .filter((b) => b.funktionen.includes('hinweise') && !redaktion.has(b.id))
    .map((b) => b.id);
}

/** Database context for notes: the editor's areas as usual, the role's in `hinweise`. */
export function hinweisKontext(zugriff: Zugriff): DbContext {
  return { ...inhaltsKontext(zugriff), hinweise: hinweisBereiche(zugriff) };
}

/**
 * Database context for switching wayfinding views: the editor's areas as usual, the areas of
 * „Wegweiser schalten“ only in `schalten` (RLS: read and switch wayfinding views there).
 */
export function schaltKontext(zugriff: Zugriff): DbContext {
  return { ...inhaltsKontext(zugriff), schalten: schaltBereiche(zugriff) };
}

/**
 * Only narrow roles („Wegweiser schalten“, „Hinweise schreiben“): no
 * editorial role, no screens, no administration. Then navigation and overview show only what
 * these roles may do; null otherwise.
 */
export function nurSchmal(zugriff: Zugriff): { wegweiser: boolean; hinweise: boolean } | null {
  if (darf(zugriff, 'inhalte') || darf(zugriff, 'bildschirme') || darf(zugriff, 'verwaltung')) {
    return null;
  }
  const wegweiser = darf(zugriff, 'wegweiser');
  const hinweise = darf(zugriff, 'hinweise');
  return wegweiser || hinweise ? { wegweiser, hinweise } : null;
}

/** Whether the person has only narrow roles (see nurSchmal). */
export function nurSchalten(zugriff: Zugriff): boolean {
  return nurSchmal(zugriff) !== null;
}

/** Database context for contents: only the areas from inhaltsBereiche, no locations. */
export function inhaltsKontext(zugriff: Zugriff): DbContext {
  return { bereiche: inhaltsBereiche(zugriff), voll: zugriff.voll, standorte: [] };
}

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
    case 'notfall':
      // Trigger and end emergencies (spec 10): the IT and the role „Notfall auslösen“, only
      // where the area has the function (0.111.0).
      return notfallBereiche(zugriff).length > 0;
    case 'inhalte':
      // Any editorial role; the area is checked per action (inhaltsBereiche).
      return (
        zugriff.voll ||
        zugriff.rollen.some((r) => (REDAKTIONS_ROLLEN as readonly string[]).includes(r.rolle))
      );
    case 'wegweiser':
      // Switch wayfinding views: editors and the role „Wegweiser schalten“.
      return (
        darf(zugriff, 'inhalte') || zugriff.rollen.some((r) => r.rolle === 'wegweiser_schalten')
      );
    case 'hinweise':
      // Notes: editors and the role „Hinweise schreiben“.
      return (
        darf(zugriff, 'inhalte') || zugriff.rollen.some((r) => r.rolle === 'hinweise_schreiben')
      );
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
