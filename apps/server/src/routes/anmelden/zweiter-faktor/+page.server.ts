import { fail, redirect } from '@sveltejs/kit';
import { loadMethoden, verifyTotpStep, type ZweiterFaktorDaten } from '#lib/server/auth/local.ts';
import { finishLogin, uhrzeit } from '#lib/server/auth/login.ts';
import { VORGANG_COOKIE, cookieOptions, safeReturnPath } from '#lib/server/auth/sessions.ts';
import { normaliseCode } from '#lib/server/auth/totp.ts';
import { deleteVorgang, loadVorgang } from '#lib/server/auth/vorgaenge.ts';
import { getPool } from '#lib/server/db/pool.ts';
import { clientIp } from '#lib/server/request.ts';
import { settings } from '#lib/server/settings.ts';
import type { Actions, PageServerLoad } from './$types';

export const load: PageServerLoad = async ({ cookies }) => {
  const pool = getPool();
  const vorgang = await loadVorgang<ZweiterFaktorDaten>(
    pool,
    cookies.get(VORGANG_COOKIE),
    'zweiter_faktor',
  );
  if (!vorgang?.benutzerId) redirect(303, '/anmelden?fehler=vorgang&lokal=1');
  return { methoden: await loadMethoden(pool, vorgang.benutzerId) };
};

export const actions: Actions = {
  totp: async (event) => {
    const pool = getPool();
    const cookie = event.cookies.get(VORGANG_COOKIE);
    const vorgang = await loadVorgang<ZweiterFaktorDaten>(pool, cookie, 'zweiter_faktor');
    if (!vorgang?.benutzerId) redirect(303, '/anmelden?fehler=vorgang&lokal=1');
    const code = normaliseCode((await event.request.formData()).get('code'));
    if (!/^\d{6}$/.test(code)) {
      return fail(400, { fehler: 'Gib den sechsstelligen Code aus deiner Authenticator-App ein.' });
    }
    const benutzer = { id: vorgang.benutzerId, anzeigename: vorgang.daten.anzeigename };
    const result = await verifyTotpStep(
      pool,
      benutzer,
      code,
      settings().settingsKey,
      clientIp(event),
    );
    if (result.ok) {
      await finishLogin(event, benutzer, 'lokal', 'totp');
      redirect(303, safeReturnPath(vorgang.daten.weiter));
    }
    if (result.gesperrt) {
      await deleteVorgang(pool, cookie);
      event.cookies.delete(VORGANG_COOKIE, cookieOptions());
      return fail(423, {
        gesperrt: true,
        fehler: `Zu viele Fehlversuche. Dein Konto ist bis ${uhrzeit(result.bis)} Uhr gesperrt.`,
      });
    }
    return fail(400, {
      fehler:
        result.uebrig === 1
          ? 'Der Code stimmt nicht. Du hast noch einen Versuch, danach wird dein Konto für 15 Minuten gesperrt.'
          : `Der Code stimmt nicht. Du hast noch ${result.uebrig} Versuche.`,
    });
  },
};
