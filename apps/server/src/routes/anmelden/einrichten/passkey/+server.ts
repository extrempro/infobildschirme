import { error, json } from '@sveltejs/kit';
import type { RegistrationResponseJSON } from '@simplewebauthn/server';
import {
  completeInvitation,
  EinladungsFehler,
  type EinrichtenDaten,
} from '#lib/server/auth/einladungen.ts';
import { finishLogin, isSameOrigin } from '#lib/server/auth/login.ts';
import { VORGANG_COOKIE } from '#lib/server/auth/sessions.ts';
import { loadVorgang, updateVorgang } from '#lib/server/auth/vorgaenge.ts';
import {
  registrationOptions,
  relyingParty,
  verifyRegistration,
} from '#lib/server/auth/webauthn.ts';
import { getPool } from '#lib/server/db/pool.ts';
import { clientIp } from '#lib/server/request.ts';
import { settings } from '#lib/server/settings.ts';
import type { RequestHandler } from './$types';

/** Registers the first passkey of an invited account and finishes the setup. */
export const POST: RequestHandler = async (event) => {
  if (!isSameOrigin(event.request, event.url)) error(403, 'Ungültige Anfrage.');
  const pool = getPool();
  const cookie = event.cookies.get(VORGANG_COOKIE);
  const vorgang = await loadVorgang<EinrichtenDaten>(pool, cookie, 'einladung');
  if (!vorgang?.benutzerId || !cookie) {
    return json(
      { fehler: 'Die Einrichtung hat zu lange gedauert. Öffne den Link aus der Einladung erneut.' },
      { status: 410 },
    );
  }
  const body = (await event.request.json().catch(() => null)) as
    { schritt: 'optionen' } | { schritt: 'pruefen'; antwort: RegistrationResponseJSON } | null;
  const rp = relyingParty(settings().publicUrl);
  const user = {
    id: vorgang.benutzerId,
    email: vorgang.daten.email,
    anzeigename: vorgang.daten.anzeigename,
  };

  if (body?.schritt === 'optionen') {
    const options = await registrationOptions(rp, user, []);
    await updateVorgang(pool, cookie, { ...vorgang.daten, challenge: options.challenge });
    return json(options);
  }
  if (body?.schritt === 'pruefen' && vorgang.daten.challenge && body.antwort) {
    const { challenge, ...rest } = vorgang.daten;
    await updateVorgang(pool, cookie, rest);
    const passkey = await verifyRegistration(rp, body.antwort, challenge).catch((err: unknown) => {
      console.error('Passkey-Registrierung abgelehnt:', err instanceof Error ? err.message : err);
      return null;
    });
    if (!passkey)
      return json(
        { fehler: 'Der Passkey konnte nicht eingerichtet werden. Versuche es noch einmal.' },
        { status: 400 },
      );
    try {
      const benutzer = await completeInvitation(
        pool,
        {
          einladungId: vorgang.daten.einladungId,
          benutzerId: vorgang.benutzerId,
          passwortHash: vorgang.daten.passwortHash,
          faktor: { art: 'passkey', passkey, name: 'Passkey' },
        },
        clientIp(event),
      );
      await finishLogin(event, benutzer, 'lokal', 'passkey');
    } catch (err) {
      if (err instanceof EinladungsFehler) return json({ fehler: err.message }, { status: 410 });
      throw err;
    }
    return json({ weiter: '/' });
  }
  error(400, 'Ungültige Anfrage.');
};
