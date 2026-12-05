import { redirect } from '@sveltejs/kit';
import { setVorgangCookie } from '#lib/server/auth/login.ts';
import { startSso } from '#lib/server/auth/oidc.ts';
import { safeReturnPath } from '#lib/server/auth/sessions.ts';
import { createVorgang } from '#lib/server/auth/vorgaenge.ts';
import { getPool } from '#lib/server/db/pool.ts';
import { anmeldeLimit } from '#lib/server/ratelimit.ts';
import { clientIp } from '#lib/server/request.ts';
import { settings } from '#lib/server/settings.ts';
import type { RequestHandler } from './$types';

const SSO_MS = 10 * 60_000;

/**
 * Starts the login at the identity provider (Authorization Code with PKCE). A plain link
 * (GET): a form post would be blocked by the CSP rule form-action 'self' on the redirect.
 */
export const GET: RequestHandler = async (event) => {
  const oidc = settings().oidc;
  if (!oidc) redirect(303, '/anmelden');
  if (!anmeldeLimit.hit(`ip:${clientIp(event)}`)) redirect(303, '/anmelden?fehler=zu_viele');
  const weiter = safeReturnPath(event.url.searchParams.get('weiter'));

  let url: URL;
  try {
    const start = await startSso(oidc);
    const token = await createVorgang(
      getPool(),
      'sso',
      null,
      { state: start.state, nonce: start.nonce, codeVerifier: start.codeVerifier, weiter },
      SSO_MS,
    );
    setVorgangCookie(event.cookies, token, SSO_MS);
    url = start.url;
  } catch (err) {
    console.error('SSO-Start fehlgeschlagen:', err instanceof Error ? err.message : err);
    redirect(303, '/anmelden?fehler=sso');
  }
  // Only the identity provider's own origin is allowed as external target.
  redirect(303, url.toString(), { external: [url.origin] });
};
