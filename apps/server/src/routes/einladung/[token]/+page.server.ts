import { fail, redirect } from '@sveltejs/kit';
import { encryptSecret } from '#lib/server/auth/crypto.ts';
import { EINRICHTEN_MS, findInvitation } from '#lib/server/auth/einladungen.ts';
import { setVorgangCookie } from '#lib/server/auth/login.ts';
import { checkPasswordRule, hashPassword } from '#lib/server/auth/password.ts';
import { newTotpSecret } from '#lib/server/auth/totp.ts';
import { createVorgang } from '#lib/server/auth/vorgaenge.ts';
import { getPool } from '#lib/server/db/pool.ts';
import { anmeldeLimit } from '#lib/server/ratelimit.ts';
import { clientIp } from '#lib/server/request.ts';
import { settings } from '#lib/server/settings.ts';
import type { Actions, PageServerLoad } from './$types';

export const load: PageServerLoad = async ({ params }) => {
  const einladung = await findInvitation(getPool(), params.token);
  if (!einladung) return { gueltig: false as const };
  return {
    gueltig: true as const,
    anzeigename: einladung.anzeigename,
    email: einladung.email,
    zuruecksetzen: einladung.art === 'zuruecksetzen',
  };
};

export const actions: Actions = {
  default: async (event) => {
    if (!anmeldeLimit.hit(`ip:${clientIp(event)}`)) {
      return fail(429, { fehler: 'Zu viele Versuche. Warte bitte einige Minuten.' });
    }
    const pool = getPool();
    const einladung = await findInvitation(pool, event.params.token);
    if (!einladung) return fail(410, { fehler: 'Der Link ist nicht mehr gültig.' });
    const form = await event.request.formData();
    const passwort = String(form.get('passwort') ?? '');
    const wiederholung = String(form.get('wiederholung') ?? '');
    const regel = checkPasswordRule(passwort);
    if (regel) return fail(400, { feld: 'passwort', fehler: regel });
    if (passwort !== wiederholung) {
      return fail(400, {
        feld: 'wiederholung',
        fehler: 'Die beiden Passwörter stimmen nicht überein.',
      });
    }
    const geheimnis = encryptSecret(newTotpSecret(), settings().settingsKey).toString('base64');
    const token = await createVorgang(
      pool,
      'einladung',
      einladung.benutzerId,
      {
        einladungId: einladung.id,
        email: einladung.email,
        anzeigename: einladung.anzeigename,
        passwortHash: await hashPassword(passwort),
        totpGeheimnis: geheimnis,
      },
      EINRICHTEN_MS,
    );
    setVorgangCookie(event.cookies, token, EINRICHTEN_MS);
    redirect(303, '/anmelden/einrichten');
  },
};
