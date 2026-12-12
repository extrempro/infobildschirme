import { redirect } from '@sveltejs/kit';
import { ansichtBeenden } from '#lib/server/auth/ansicht.ts';
import { getPool } from '#lib/server/db/pool.ts';
import { requireLogin } from '#lib/server/guard.ts';
import { clientIp } from '#lib/server/request.ts';
import type { RequestHandler } from './$types';

/** Ends „Ansicht als …“ (bar at the top); back to the accounts. */
export const POST: RequestHandler = async (event) => {
  const { sitzung, token } = requireLogin(event.locals);
  await ansichtBeenden(
    getPool(),
    token,
    { id: sitzung.benutzer.id, anzeigename: sitzung.benutzer.anzeigename },
    clientIp(event),
  );
  redirect(303, '/verwaltung/benutzer');
};
