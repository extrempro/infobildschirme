import { redirect } from '@sveltejs/kit';
import type { Handle } from '@sveltejs/kit/hooks';
import { loadAccess } from '#lib/server/auth/access.ts';
import {
  SESSION_COOKIE,
  cookieOptions,
  deleteSession,
  loadSession,
} from '#lib/server/auth/sessions.ts';
import { getPool } from '#lib/server/db/pool.ts';
import { applySecurityHeaders } from '#lib/server/headers.ts';
import { bodyPruefen, isPublicPath } from '#lib/server/request.ts';

export const handle: Handle = async ({ event, resolve }) => {
  event.locals.sitzung = null;
  event.locals.zugriff = null;
  event.locals.sitzungsToken = null;

  const path = event.url.pathname;
  const zuGross = bodyPruefen(event.request, path);
  if (zuGross) {
    applySecurityHeaders(zuGross.headers);
    return zuGross;
  }
  const token = event.cookies.get(SESSION_COOKIE);
  if (token && path !== '/healthz' && !path.startsWith('/_app/')) {
    const pool = getPool();
    const sitzung = await loadSession(pool, token);
    if (sitzung) {
      event.locals.sitzung = sitzung;
      event.locals.sitzungsToken = token;
      const zugriff = await loadAccess(pool, sitzung.benutzer.id, sitzung.bereichAuswahl);
      if (zugriff.rollen.length === 0) {
        // All roles removed: the session ends immediately (spec 4.2).
        await deleteSession(pool, token);
        event.cookies.delete(SESSION_COOKIE, cookieOptions());
        redirect(303, '/anmelden?fehler=keine_rolle');
      }
      event.locals.zugriff = zugriff;
    } else {
      event.cookies.delete(SESSION_COOKIE, cookieOptions());
    }
  }

  if (!event.locals.sitzung && !isPublicPath(path)) {
    const params = new URLSearchParams();
    const weiter = path + event.url.search;
    if (weiter !== '/') params.set('weiter', weiter);
    if (token) params.set('abgelaufen', '1');
    const query = params.toString();
    redirect(303, `/anmelden${query ? `?${query}` : ''}`);
  }

  const response = await resolve(event);
  applySecurityHeaders(response.headers);
  if (event.locals.sitzung && !response.headers.has('cache-control')) {
    response.headers.set('cache-control', 'no-store');
  }
  return response;
};
