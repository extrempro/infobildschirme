import { error, json } from '@sveltejs/kit';
import type { AuthenticationResponseJSON } from '@simplewebauthn/server';
import {
  loadPasskeys,
  verifyPasskeyStep,
  type ZweiterFaktorDaten,
} from '#lib/server/auth/local.ts';
import { finishLogin, isSameOrigin, uhrzeit } from '#lib/server/auth/login.ts';
import { VORGANG_COOKIE, cookieOptions, safeReturnPath } from '#lib/server/auth/sessions.ts';
import { deleteVorgang, loadVorgang, updateVorgang } from '#lib/server/auth/vorgaenge.ts';
import { authenticationOptions, relyingParty } from '#lib/server/auth/webauthn.ts';
import { getPool } from '#lib/server/db/pool.ts';
import { clientIp } from '#lib/server/request.ts';
import { settings } from '#lib/server/settings.ts';
import type { RequestHandler } from './$types';

/** Passkey as second factor: step „optionen“ creates the challenge, „pruefen“ checks the answer. */
export const POST: RequestHandler = async (event) => {
  if (!isSameOrigin(event.request, event.url)) error(403, 'Ungültige Anfrage.');
  const pool = getPool();
  const cookie = event.cookies.get(VORGANG_COOKIE);
  const vorgang = await loadVorgang<ZweiterFaktorDaten>(pool, cookie, 'zweiter_faktor');
  if (!vorgang?.benutzerId || !cookie) {
    return json(
      { fehler: 'Die Anmeldung hat zu lange gedauert. Bitte melde dich erneut an.', neu: true },
      { status: 410 },
    );
  }
  const body = (await event.request.json().catch(() => null)) as
    { schritt: 'optionen' } | { schritt: 'pruefen'; antwort: AuthenticationResponseJSON } | null;
  const rp = relyingParty(settings().publicUrl);

  if (body?.schritt === 'optionen') {
    const passkeys = await loadPasskeys(pool, vorgang.benutzerId);
    const options = await authenticationOptions(rp, passkeys);
    await updateVorgang(pool, cookie, { ...vorgang.daten, challenge: options.challenge });
    return json(options);
  }
  if (body?.schritt === 'pruefen' && vorgang.daten.challenge && body.antwort) {
    const benutzer = { id: vorgang.benutzerId, anzeigename: vorgang.daten.anzeigename };
    // A challenge is valid once.
    await updateVorgang(pool, cookie, {
      weiter: vorgang.daten.weiter,
      anzeigename: vorgang.daten.anzeigename,
    });
    const result = await verifyPasskeyStep(
      pool,
      rp,
      benutzer,
      body.antwort,
      vorgang.daten.challenge,
      clientIp(event),
    );
    if (result.ok) {
      await finishLogin(event, benutzer, 'lokal', 'passkey');
      return json({ weiter: safeReturnPath(vorgang.daten.weiter) });
    }
    if (result.gesperrt) {
      await deleteVorgang(pool, cookie);
      event.cookies.delete(VORGANG_COOKIE, cookieOptions());
      return json(
        {
          fehler: `Zu viele Fehlversuche. Dein Konto ist bis ${uhrzeit(result.bis)} Uhr gesperrt.`,
          neu: true,
        },
        { status: 423 },
      );
    }
    return json(
      { fehler: 'Der Passkey konnte nicht bestätigt werden. Versuche es noch einmal.' },
      { status: 400 },
    );
  }
  error(400, 'Ungültige Anfrage.');
};
