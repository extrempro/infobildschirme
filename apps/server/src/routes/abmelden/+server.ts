import { redirect } from '@sveltejs/kit';
import { writeAudit } from '#lib/server/audit.ts';
import {
  SESSION_COOKIE,
  cookieOptions,
  deleteSession,
  safeReturnPath,
} from '#lib/server/auth/sessions.ts';
import { getPool } from '#lib/server/db/pool.ts';
import { clientIp } from '#lib/server/request.ts';
import type { RequestHandler } from './$types';

/** Logout ends the session on the server. The login at the identity provider stays (spec 5.3). */
export const POST: RequestHandler = async (event) => {
  const { locals, cookies } = event;
  const pool = getPool();
  // „Neu anmelden“ (fresh login for sensitive steps): back to the page afterwards.
  const form = await event.request.formData().catch(() => null);
  const weiter = form?.get('weiter');
  if (locals.sitzungsToken) {
    await deleteSession(pool, locals.sitzungsToken);
    if (locals.sitzung) {
      await writeAudit(pool, {
        benutzer: {
          id: locals.sitzung.benutzer.id,
          anzeigename: locals.sitzung.benutzer.anzeigename,
        },
        modul: 'anmeldung',
        aktion: 'abgemeldet',
        ergebnis: 'ok',
        ip: clientIp(event),
      });
    }
  }
  cookies.delete(SESSION_COOKIE, cookieOptions());
  if (typeof weiter === 'string' && weiter.startsWith('/')) {
    redirect(303, `/anmelden?weiter=${encodeURIComponent(safeReturnPath(weiter))}`);
  }
  redirect(303, '/anmelden?abgemeldet=1');
};
