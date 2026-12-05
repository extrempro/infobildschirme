import type { Cookies, RequestEvent } from '@sveltejs/kit';
import { shortenIp, writeAudit } from '../audit.ts';
import { getPool } from '../db/pool.ts';
import { clientIp } from '../request.ts';
import { SESSION_COOKIE, VORGANG_COOKIE, cookieOptions, createSession } from './sessions.ts';
import { deleteVorgang } from './vorgaenge.ts';

export type Methode = 'sso' | 'passkey' | 'totp';

/**
 * Last step of every login: new session (never reuse an old one), cookie, audit entry,
 * remove the login step.
 */
export async function finishLogin(
  event: Pick<RequestEvent, 'cookies' | 'getClientAddress'>,
  benutzer: { id: string; anzeigename: string },
  art: 'sso' | 'lokal',
  methode: Methode,
): Promise<void> {
  const pool = getPool();
  const ip = clientIp(event);
  const token = await createSession(pool, { benutzerId: benutzer.id, art, ip }, shortenIp);
  await writeAudit(pool, {
    benutzer,
    modul: 'anmeldung',
    aktion: 'angemeldet',
    ergebnis: 'ok',
    details: { methode },
    ip,
  });
  await deleteVorgang(pool, event.cookies.get(VORGANG_COOKIE));
  event.cookies.delete(VORGANG_COOKIE, cookieOptions());
  event.cookies.set(SESSION_COOKIE, token, cookieOptions());
}

export function setVorgangCookie(cookies: Cookies, token: string, ttlMs: number): void {
  cookies.set(VORGANG_COOKIE, token, cookieOptions(Math.round(ttlMs / 1000)));
}

/** JSON endpoints: only same-origin requests (form posts are checked by SvelteKit itself). */
export function isSameOrigin(request: Request, url: URL): boolean {
  const origin = request.headers.get('origin');
  return origin !== null && origin === url.origin;
}

export function uhrzeit(d: Date): string {
  return new Intl.DateTimeFormat('de-DE', {
    hour: '2-digit',
    minute: '2-digit',
    timeZone: 'Europe/Berlin',
  }).format(d);
}
