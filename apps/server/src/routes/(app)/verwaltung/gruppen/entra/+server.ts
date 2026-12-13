// Connect the group search (from 0.78.0): the IT person signs in once more at the identity
// provider and grants a short-lived token for reading groups (delegated, variant A).
import { error, redirect } from '@sveltejs/kit';
import { setVorgangCookie } from '#lib/server/auth/login.ts';
import { startGraph } from '#lib/server/auth/oidc.ts';
import { createVorgang } from '#lib/server/auth/vorgaenge.ts';
import { getPool } from '#lib/server/db/pool.ts';
import { requireRight } from '#lib/server/guard.ts';
import { anmeldeLimit } from '#lib/server/ratelimit.ts';
import { clientIp } from '#lib/server/request.ts';
import { settings } from '#lib/server/settings.ts';
import type { RequestHandler } from './$types';

const DAUER_MS = 10 * 60_000;

export const GET: RequestHandler = async (event) => {
  const a = requireRight(event.locals, 'verwaltung');
  const oidc = settings().oidc;
  if (!oidc?.gruppensuche) error(404, 'Die Gruppensuche ist nicht eingerichtet.');
  if (event.locals.ansicht) error(403, 'In der Ansicht als … geht das nicht.');
  if (a.sitzung.art !== 'sso') redirect(303, '/verwaltung/gruppen?entra=nur_sso');
  if (!anmeldeLimit.hit(`ip:${clientIp(event)}`)) {
    redirect(303, '/verwaltung/gruppen?entra=zu_viele');
  }
  let url: URL;
  try {
    const start = await startGraph(oidc);
    const token = await createVorgang(
      getPool(),
      'sso',
      a.sitzung.benutzer.id,
      {
        zweck: 'gruppensuche',
        state: start.state,
        nonce: start.nonce,
        codeVerifier: start.codeVerifier,
        weiter: '/verwaltung/gruppen',
      },
      DAUER_MS,
    );
    setVorgangCookie(event.cookies, token, DAUER_MS);
    url = start.url;
  } catch (err) {
    console.error('Gruppensuche: Start fehlgeschlagen:', err instanceof Error ? err.message : err);
    redirect(303, '/verwaltung/gruppen?entra=fehler');
  }
  redirect(303, url.toString(), { external: [url.origin] });
};
