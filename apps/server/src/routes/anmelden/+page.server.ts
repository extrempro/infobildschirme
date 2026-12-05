import { fail, redirect } from '@sveltejs/kit';
import { z } from 'zod';
import { checkPassword, ZWEITER_FAKTOR_MS } from '#lib/server/auth/local.ts';
import { setVorgangCookie, uhrzeit } from '#lib/server/auth/login.ts';
import { safeReturnPath } from '#lib/server/auth/sessions.ts';
import { createVorgang } from '#lib/server/auth/vorgaenge.ts';
import { getPool } from '#lib/server/db/pool.ts';
import { anmeldeLimit, passwortLimit } from '#lib/server/ratelimit.ts';
import { clientIp } from '#lib/server/request.ts';
import { settings } from '#lib/server/settings.ts';
import type { Actions, PageServerLoad } from './$types';

const FEHLER: Record<string, string> = {
  keine_rolle:
    'Deinem Konto ist keine Rolle zugewiesen. Wende dich an die IT, wenn du Zugang brauchst.',
  sso: 'Die Anmeldung mit dem Firmenkonto hat nicht geklappt. Versuche es bitte noch einmal.',
  vorgang: 'Die Anmeldung hat zu lange gedauert. Bitte melde dich erneut an.',
  zu_viele: 'Zu viele Anmeldeversuche. Warte bitte einige Minuten.',
};

export const load: PageServerLoad = ({ locals, url }) => {
  const weiter = safeReturnPath(url.searchParams.get('weiter'));
  if (locals.sitzung) redirect(303, weiter);
  const fehlerKey = url.searchParams.get('fehler');
  return {
    ssoVerfuegbar: settings().oidc !== null,
    status: url.searchParams.has('abgemeldet')
      ? ('abgemeldet' as const)
      : url.searchParams.has('abgelaufen')
        ? ('abgelaufen' as const)
        : null,
    fehler: fehlerKey ? (FEHLER[fehlerKey] ?? null) : null,
    weiter,
    lokalOffen: url.searchParams.has('lokal'),
  };
};

const lokalSchema = z.object({
  email: z.string().trim().max(254),
  passwort: z.string().max(1024),
  weiter: z.string().max(512).optional(),
});

export const actions: Actions = {
  lokal: async (event) => {
    const form = Object.fromEntries(await event.request.formData());
    const parsed = lokalSchema.safeParse(form);
    const email = parsed.success ? parsed.data.email : '';
    if (!parsed.success || !email || !parsed.data.passwort) {
      return fail(400, {
        lokal: true,
        email,
        fehler: 'Gib deine E-Mail-Adresse und dein Passwort ein.',
      });
    }
    const ip = clientIp(event);
    if (!anmeldeLimit.hit(`ip:${ip}`) || !passwortLimit.hit(`${ip}|${email.toLowerCase()}`)) {
      return fail(429, { lokal: true, email, fehler: FEHLER.zu_viele });
    }
    const pool = getPool();
    const result = await checkPassword(pool, email, parsed.data.passwort, ip);
    if (!result.ok) {
      const fehler =
        result.grund === 'gesperrt'
          ? `Dein Konto ist nach mehreren Fehlversuchen bis ${uhrzeit(result.bis)} Uhr gesperrt. Versuche es danach erneut.`
          : 'E-Mail-Adresse oder Passwort stimmen nicht.';
      return fail(400, { lokal: true, email, fehler });
    }
    const token = await createVorgang(
      pool,
      'zweiter_faktor',
      result.benutzer.id,
      { weiter: safeReturnPath(parsed.data.weiter), anzeigename: result.benutzer.anzeigename },
      ZWEITER_FAKTOR_MS,
    );
    setVorgangCookie(event.cookies, token, ZWEITER_FAKTOR_MS);
    redirect(303, '/anmelden/zweiter-faktor');
  },
};
