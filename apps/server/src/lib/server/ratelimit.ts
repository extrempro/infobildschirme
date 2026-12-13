/**
 * Fixed-window rate limit in memory. Sufficient for one server instance; with several
 * instances the limits apply per instance.
 */
export class RateLimiter {
  private readonly hits = new Map<string, { count: number; until: number }>();
  private readonly limit: number;
  private readonly windowMs: number;
  private readonly now: () => number;

  constructor(limit: number, windowMs: number, now: () => number = Date.now) {
    this.limit = limit;
    this.windowMs = windowMs;
    this.now = now;
  }

  /** Counts one attempt; false when the limit is exceeded. */
  hit(key: string): boolean {
    const t = this.now();
    if (this.hits.size > 10_000) this.prune(t);
    const entry = this.hits.get(key);
    if (!entry || entry.until <= t) {
      this.hits.set(key, { count: 1, until: t + this.windowMs });
      return true;
    }
    entry.count += 1;
    return entry.count <= this.limit;
  }

  reset(key: string): void {
    this.hits.delete(key);
  }

  private prune(t: number): void {
    for (const [k, v] of this.hits) if (v.until <= t) this.hits.delete(k);
  }
}

const WINDOW_MS = 15 * 60_000;

/** Positive whole number from the environment, otherwise the default. */
export function limitFromEnv(name: string, fallback: number, env = process.env): number {
  const value = Number(env[name]);
  return Number.isInteger(value) && value > 0 ? value : fallback;
}

/**
 * Per address: generous, because many people may share one address (NAT, VPN).
 * Covers SSO start, password step and invitation links.
 */
export const anmeldeLimit = new RateLimiter(
  limitFromEnv('RATE_LIMIT_ANMELDUNG_IP', 300),
  WINDOW_MS,
);

/** Per address and account: password guessing against one local account. */
export const passwortLimit = new RateLimiter(limitFromEnv('RATE_LIMIT_PASSWORT', 10), WINDOW_MS);

/** Pairing requests of agents: per address and per device ID (spec 6.1). */
export const kopplungIpLimit = new RateLimiter(
  limitFromEnv('RATE_LIMIT_KOPPLUNG_IP', 60),
  WINDOW_MS,
);
export const kopplungGeraetLimit = new RateLimiter(
  limitFromEnv('RATE_LIMIT_KOPPLUNG_GERAET', 10),
  WINDOW_MS,
);
/** Renewal of device certificates (spec 6.1): rare, many players may share an address. */
export const erneuerungLimit = new RateLimiter(
  limitFromEnv('RATE_LIMIT_ERNEUERUNG_IP', 30),
  WINDOW_MS,
);
/** Fetching the certificate (agents poll every few seconds). */
export const abholLimit = new RateLimiter(limitFromEnv('RATE_LIMIT_ABHOLEN_IP', 1200), WINDOW_MS);

/** Code entry per person (spec 6.1), each for pairing and for swapping: codes cannot be tried out. */
export const codeLimit = new RateLimiter(limitFromEnv('RATE_LIMIT_KOPPLUNGSCODE', 20), WINDOW_MS);
export const tauschLimit = new RateLimiter(limitFromEnv('RATE_LIMIT_KOPPLUNGSCODE', 20), WINDOW_MS);

/** Media uploads per person (spec 7.1). */
export const uploadLimit = new RateLimiter(limitFromEnv('RATE_LIMIT_UPLOAD', 120), WINDOW_MS);

/** Requests of the build service and wrong tokens (from 0.84.0): it asks every 15 s. */
export const bauLimit = new RateLimiter(limitFromEnv('RATE_LIMIT_BAU', 600), WINDOW_MS);
