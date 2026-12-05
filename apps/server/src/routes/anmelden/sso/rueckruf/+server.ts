import { redirect } from '@sveltejs/kit';
import { writeAudit } from '#lib/server/audit.ts';
import { finishLogin } from '#lib/server/auth/login.ts';
import { finishSso } from '#lib/server/auth/oidc.ts';
import { VORGANG_COOKIE, cookieOptions, safeReturnPath } from '#lib/server/auth/sessions.ts';
import { ssoLogin } from '#lib/server/auth/sso.ts';
import { deleteVorgang, loadVorgang } from '#lib/server/auth/vorgaenge.ts';
import { getPool } from '#lib/server/db/pool.ts';
import { clientIp } from '#lib/server/request.ts';
import { settings } from '#lib/server/settings.ts';
import type { RequestHandler } from './$types';

interface SsoDaten {
  state: string;
  nonce: string;
  codeVerifier: string;
  weiter: string;
}

/** Return from the identity provider: check state/nonce/PKCE, sync roles, start session. */
export const GET: RequestHandler = async (event) => {
  const oidc = settings().oidc;
  if (!oidc) redirect(303, '/anmelden');
  const pool = getPool();
  const ip = clientIp(event);
  const cookie = event.cookies.get(VORGANG_COOKIE);
  const vorgang = await loadVorgang<SsoDaten>(pool, cookie, 'sso');
  if (!vorgang) redirect(303, '/anmelden?fehler=vorgang');
  // The login step is used once, whatever happens next.
  await deleteVorgang(pool, cookie);
  event.cookies.delete(VORGANG_COOKIE, cookieOptions());

  let ziel: string;
  try {
    const claims = await finishSso(oidc, event.url, vorgang.daten);
    const result = await ssoLogin(pool, claims, oidc.verwaltungGruppe, ip);
    if (!result.hatRollen) {
      await writeAudit(pool, {
        benutzer: result.benutzer,
        modul: 'anmeldung',
        aktion: 'keine_rolle',
        ergebnis: 'abgelehnt',
        details: { methode: 'sso' },
        ip,
      });
      ziel = '/anmelden?fehler=keine_rolle';
    } else {
      await finishLogin(event, result.benutzer, 'sso', 'sso');
      ziel = safeReturnPath(vorgang.daten.weiter);
    }
  } catch (err) {
    console.error('SSO-Rückkehr fehlgeschlagen:', err instanceof Error ? err.message : err);
    await writeAudit(pool, {
      modul: 'anmeldung',
      aktion: 'sso_fehler',
      ergebnis: 'fehler',
      ip,
    });
    ziel = '/anmelden?fehler=sso';
  }
  redirect(303, ziel);
};
