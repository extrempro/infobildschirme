// Drafts of the page editor (from 0.55.0): the editor sends its form while you work; the
// preview shows the draft without saving it. Kept in the memory of this server process only,
// per person, for 30 minutes; nothing is written to the database or the audit log.
import { limitFromEnv, RateLimiter } from './ratelimit.ts';
import type { Raster } from './seiten.ts';

export interface Entwurf {
  benutzer: string;
  bereichId: string;
  raster: Raster;
  /** Zones in their stored form (zonenSpeicherform). */
  zonen: Record<string, unknown>[];
  dauer_ms: number;
  /** Counts up on every change; the preview reloads when it changes. */
  version: number;
  zeit: number;
}

export const ENTWURF_TTL_MS = 30 * 60_000;
export const ENTWURF_MAX = 500;

/** Sends per person and minute: one change every half second is about 120. */
export const entwurfLimit = new RateLimiter(limitFromEnv('RATE_LIMIT_ENTWURF', 240), 60_000);

export class Entwuerfe {
  private readonly liste = new Map<string, Entwurf>();
  private readonly now: () => number;

  constructor(now: () => number = Date.now) {
    this.now = now;
  }

  /** Stores a draft; false if the id belongs to someone else. */
  setzen(id: string, e: Omit<Entwurf, 'version' | 'zeit'>): boolean {
    const t = this.now();
    this.aufraeumen(t);
    const alt = this.liste.get(id);
    if (alt && alt.benutzer !== e.benutzer) return false;
    // re-inserted: the Map keeps the order of the last change, the oldest go first
    this.liste.delete(id);
    this.liste.set(id, { ...e, version: (alt?.version ?? 0) + 1, zeit: t });
    while (this.liste.size > ENTWURF_MAX) {
      const erster = this.liste.keys().next().value;
      if (erster === undefined) break;
      this.liste.delete(erster);
    }
    return true;
  }

  /** The person's draft, or null (unknown, someone else's or expired). */
  holen(id: string, benutzer: string): Entwurf | null {
    const e = this.liste.get(id);
    if (!e || e.benutzer !== benutzer || e.zeit + ENTWURF_TTL_MS <= this.now()) return null;
    return e;
  }

  get groesse(): number {
    return this.liste.size;
  }

  private aufraeumen(t: number) {
    for (const [id, e] of this.liste) {
      if (e.zeit + ENTWURF_TTL_MS > t) break;
      this.liste.delete(id);
    }
  }
}

export const entwuerfe = new Entwuerfe();
