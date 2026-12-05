import type { Pool } from 'pg';
import { randomToken, sha256 } from './crypto.ts';

export const SESSION_COOKIE = '__Host-signage';
export const VORGANG_COOKIE = '__Host-signage-vorgang';
export const KONTO_COOKIE = '__Host-signage-konto';

/** Idle timeout 30 minutes, at most 8 hours (decision 2026-12, see docs/entscheidungen.md). */
export const IDLE_MS = 30 * 60_000;
export const MAX_MS = 8 * 60 * 60_000;
/** last activity is written at most once per minute. */
const TOUCH_MS = 60_000;

export const cookieOptions = (maxAgeSeconds?: number) => ({
  path: '/',
  httpOnly: true,
  secure: true,
  sameSite: 'lax' as const,
  ...(maxAgeSeconds ? { maxAge: maxAgeSeconds } : {}),
});

export interface SitzungsBenutzer {
  id: string;
  art: 'sso' | 'lokal';
  anzeigename: string;
  email: string | null;
}

export interface Sitzung {
  benutzer: SitzungsBenutzer;
  art: 'sso' | 'lokal';
  bereichAuswahl: string | null;
  erstelltAm: Date;
}

export async function createSession(
  pool: Pool,
  input: { benutzerId: string; art: 'sso' | 'lokal'; ip: string | null },
  ipShort: (ip: string | null) => string | null,
): Promise<string> {
  const token = randomToken();
  await pool.query(
    `INSERT INTO sitzungen (token_hash, benutzer_id, art, laeuft_ab, ip_gekuerzt)
     VALUES ($1, $2, $3, now() + make_interval(secs => $4), $5)`,
    [sha256(token), input.benutzerId, input.art, MAX_MS / 1000, ipShort(input.ip)],
  );
  return token;
}

/** Valid session or null (expired, idle too long, account inactive). */
export async function loadSession(pool: Pool, token: string): Promise<Sitzung | null> {
  const hash = sha256(token);
  const { rows } = await pool.query<{
    id: string;
    art_benutzer: 'sso' | 'lokal';
    anzeigename: string;
    email: string | null;
    art: 'sso' | 'lokal';
    bereich_auswahl: string | null;
    erstellt_am: Date;
    letzte_aktivitaet: Date;
  }>(
    `SELECT b.id, b.art AS art_benutzer, b.anzeigename, b.email, s.art, s.bereich_auswahl,
            s.erstellt_am, s.letzte_aktivitaet
       FROM sitzungen s JOIN benutzer b ON b.id = s.benutzer_id
      WHERE s.token_hash = $1 AND b.aktiv
        AND s.laeuft_ab > now()
        AND s.letzte_aktivitaet > now() - make_interval(secs => $2)`,
    [hash, IDLE_MS / 1000],
  );
  const row = rows[0];
  if (!row) {
    await pool.query('DELETE FROM sitzungen WHERE token_hash = $1', [hash]);
    return null;
  }
  if (Date.now() - row.letzte_aktivitaet.getTime() > TOUCH_MS) {
    await pool.query('UPDATE sitzungen SET letzte_aktivitaet = now() WHERE token_hash = $1', [
      hash,
    ]);
  }
  return {
    benutzer: { id: row.id, art: row.art_benutzer, anzeigename: row.anzeigename, email: row.email },
    art: row.art,
    bereichAuswahl: row.bereich_auswahl,
    erstelltAm: row.erstellt_am,
  };
}

export async function deleteSession(pool: Pool, token: string): Promise<void> {
  await pool.query('DELETE FROM sitzungen WHERE token_hash = $1', [sha256(token)]);
}

export async function setBereichAuswahl(pool: Pool, token: string, bereichId: string | null) {
  await pool.query('UPDATE sitzungen SET bereich_auswahl = $2 WHERE token_hash = $1', [
    sha256(token),
    bereichId,
  ]);
}

/** Only internal paths are allowed as return target after login (no open redirect). */
export function safeReturnPath(value: string | null | undefined): string {
  if (!value || value.length > 512) return '/';
  if (!value.startsWith('/') || value.startsWith('//') || value.startsWith('/\\')) return '/';
  // No control characters (header injection, odd parsing).
  if ([...value].some((ch) => ch.charCodeAt(0) < 0x20)) return '/';
  if (value.startsWith('/anmelden') || value.startsWith('/abmelden')) return '/';
  return value;
}
