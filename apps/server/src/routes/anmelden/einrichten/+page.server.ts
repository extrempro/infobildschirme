import { fail, redirect } from '@sveltejs/kit';
import { decryptSecret } from '#lib/server/auth/crypto.ts';
import {
  completeInvitation,
  EinladungsFehler,
  type EinrichtenDaten,
} from '#lib/server/auth/einladungen.ts';
import { finishLogin } from '#lib/server/auth/login.ts';
import { VORGANG_COOKIE } from '#lib/server/auth/sessions.ts';
import { checkTotp, normaliseCode, totpQrDataUrl, totpUri } from '#lib/server/auth/totp.ts';
import { loadVorgang } from '#lib/server/auth/vorgaenge.ts';
import { getPool } from '#lib/server/db/pool.ts';
import { clientIp } from '#lib/server/request.ts';
import { settings } from '#lib/server/settings.ts';
import type { Actions, PageServerLoad } from './$types';

export const load: PageServerLoad = async ({ cookies }) => {
  const vorgang = await loadVorgang<EinrichtenDaten>(
    getPool(),
    cookies.get(VORGANG_COOKIE),
    'einladung',
  );
  if (!vorgang?.benutzerId) return { gueltig: false as const };
  const geheimnis = decryptSecret(
    Buffer.from(vorgang.daten.totpGeheimnis, 'base64'),
    settings().settingsKey,
  );
  const uri = totpUri(geheimnis, vorgang.daten.email);
  return {
    gueltig: true as const,
    email: vorgang.daten.email,
    totp: { geheimnis: geheimnis.replace(/(.{4})/g, '$1 ').trim(), qr: totpQrDataUrl(uri) },
  };
};

export const actions: Actions = {
  totp: async (event) => {
    const pool = getPool();
    const vorgang = await loadVorgang<EinrichtenDaten>(
      pool,
      event.cookies.get(VORGANG_COOKIE),
      'einladung',
    );
    if (!vorgang?.benutzerId)
      return fail(410, {
        fehler: 'Die Einrichtung hat zu lange gedauert. Öffne den Link aus der Einladung erneut.',
      });
    const code = normaliseCode((await event.request.formData()).get('code'));
    const key = settings().settingsKey;
    const geheimnis = decryptSecret(Buffer.from(vorgang.daten.totpGeheimnis, 'base64'), key);
    const schritt = await checkTotp(geheimnis, code, 0);
    if (schritt === null) {
      return fail(400, {
        fehler:
          'Der Code stimmt nicht. Prüfe die Uhrzeit auf deinem Handy und gib den aktuellen Code ein.',
      });
    }
    let benutzer: { id: string; anzeigename: string };
    try {
      benutzer = await completeInvitation(
        pool,
        {
          einladungId: vorgang.daten.einladungId,
          benutzerId: vorgang.benutzerId,
          passwortHash: vorgang.daten.passwortHash,
          faktor: {
            art: 'totp',
            geheimnis: Buffer.from(vorgang.daten.totpGeheimnis, 'base64'),
            schritt,
          },
        },
        clientIp(event),
      );
    } catch (err) {
      if (err instanceof EinladungsFehler) return fail(410, { fehler: err.message });
      throw err;
    }
    await finishLogin(event, benutzer, 'lokal', 'totp');
    redirect(303, '/');
  },
};
