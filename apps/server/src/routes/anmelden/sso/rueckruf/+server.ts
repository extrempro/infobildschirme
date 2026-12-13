import { redirect } from '@sveltejs/kit';
import { writeAudit } from '#lib/server/audit.ts';
import { darf } from '#lib/server/auth/rights.ts';
import { sha256 } from '#lib/server/auth/crypto.ts';
import { finishLogin } from '#lib/server/auth/login.ts';
import { graphMerken } from '#lib/server/auth/graph.ts';
import { finishGraph, finishSso } from '#lib/server/auth/oidc.ts';
import { VORGANG_COOKIE, cookieOptions, safeReturnPath } from '#lib/server/auth/sessions.ts';
import { ssoLogin } from '#lib/server/auth/sso.ts';
import { deleteVorgang, loadVorgang } from '#lib/server/auth/vorgaenge.ts';
import { getPool } from '#lib/server/db/pool.ts';
import { clientIp } from '#lib/server/request.ts';
import { settings } from '#lib/server/settings.ts';
import type { RequestHandler } from './$types';

interface SsoDaten {
  /** Second use (from 0.78.0): token for the group search instead of a login. */
  zweck?: 'gruppensuche';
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

  if (vorgang.daten.zweck === 'gruppensuche') {
    redirect(303, await gruppensuche(event, vorgang.benutzerId, vorgang.daten, ip));
  }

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

/**
 * Return for the group search: only for the same, still signed-in IT person, and only if the
 * identity provider confirms the same account (sub). The token stays in memory.
 */
async function gruppensuche(
  event: Parameters<RequestHandler>[0],
  benutzerId: string | null,
  daten: SsoDaten,
  ip: string | null,
): Promise<string> {
  const oidc = settings().oidc;
  const sitzung = event.locals.sitzung;
  const token = event.locals.sitzungsToken;
  if (!oidc?.gruppensuche || !sitzung || !token || sitzung.benutzer.id !== benutzerId) {
    return '/verwaltung/gruppen?entra=fehler';
  }
  if (!event.locals.zugriff || !darf(event.locals.zugriff, 'verwaltung') || event.locals.ansicht) {
    return '/verwaltung/gruppen?entra=fehler';
  }
  const pool = getPool();
  try {
    const zugang = await finishGraph(oidc, event.url, daten);
    const r = await pool.query<{ oidc_sub: string | null }>(
      'SELECT oidc_sub FROM benutzer WHERE id = $1',
      [sitzung.benutzer.id],
    );
    if (!r.rows[0]?.oidc_sub || r.rows[0].oidc_sub !== zugang.sub) {
      await writeAudit(pool, {
        benutzer: { id: sitzung.benutzer.id, anzeigename: sitzung.benutzer.anzeigename },
        modul: 'verwaltung',
        aktion: 'gruppensuche_verbunden',
        ergebnis: 'abgelehnt',
        details: { grund: 'anderes Konto' },
        ip,
      });
      return '/verwaltung/gruppen?entra=anderes_konto';
    }
    graphMerken(sha256(token).toString('hex'), zugang.token, zugang.gueltigMs);
    await writeAudit(pool, {
      benutzer: { id: sitzung.benutzer.id, anzeigename: sitzung.benutzer.anzeigename },
      modul: 'verwaltung',
      aktion: 'gruppensuche_verbunden',
      ergebnis: 'ok',
      ip,
    });
    return '/verwaltung/gruppen?entra=verbunden';
  } catch (err) {
    console.error(
      'Gruppensuche: Rückkehr fehlgeschlagen:',
      err instanceof Error ? err.message : err,
    );
    return '/verwaltung/gruppen?entra=fehler';
  }
}
