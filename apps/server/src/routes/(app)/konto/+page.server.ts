import { fail } from '@sveltejs/kit';
import { z } from 'zod';
import { decryptSecret, encryptSecret } from '#lib/server/auth/crypto.ts';
import { addTotp, KontoFehler, removeFaktor } from '#lib/server/auth/konto.ts';
import { loadPasskeys } from '#lib/server/auth/local.ts';
import { ROLLEN_NAMEN } from '#lib/server/auth/rights.ts';
import { KONTO_COOKIE, cookieOptions } from '#lib/server/auth/sessions.ts';
import {
  checkTotp,
  newTotpSecret,
  normaliseCode,
  totpQrDataUrl,
  totpUri,
} from '#lib/server/auth/totp.ts';
import { createVorgang, deleteVorgang, loadVorgang } from '#lib/server/auth/vorgaenge.ts';
import { getPool } from '#lib/server/db/pool.ts';
import { handelnd, requireLogin } from '#lib/server/guard.ts';
import { clientIp } from '#lib/server/request.ts';
import { settings } from '#lib/server/settings.ts';
import type { Actions, PageServerLoad } from './$types';

const KONTO_MS = 10 * 60_000;

export const load: PageServerLoad = async ({ locals }) => {
  const a = requireLogin(locals);
  const b = a.sitzung.benutzer;
  const pool = getPool();
  const lokal = b.art === 'lokal';
  const passkeys = lokal ? await loadPasskeys(pool, b.id) : [];
  const totp = lokal
    ? (await pool.query('SELECT 1 FROM totp WHERE benutzer_id = $1', [b.id])).rowCount === 1
    : false;
  return {
    konto: { anzeigename: b.anzeigename, email: b.email, art: b.art },
    rollen: [...new Set(a.zugriff.rollen.map((r) => ROLLEN_NAMEN[r.rolle]))],
    passkeys: passkeys.map((p) => ({
      id: p.id,
      name: p.name,
      erstelltAm: p.erstellt_am,
      zuletzt: p.zuletzt_benutzt,
    })),
    totp,
  };
};

function nurLokal(a: ReturnType<typeof requireLogin>) {
  if (a.sitzung.benutzer.art !== 'lokal')
    return fail(400, {
      fehler: 'Firmenkonten verwalten den zweiten Faktor beim Identity Provider.',
    });
  return null;
}

export const actions: Actions = {
  totpStarten: async (event) => {
    const a = requireLogin(event.locals);
    const nein = nurLokal(a);
    if (nein) return nein;
    const geheimnis = newTotpSecret();
    const pool = getPool();
    await deleteVorgang(pool, event.cookies.get(KONTO_COOKIE));
    const token = await createVorgang(
      pool,
      'konto',
      a.sitzung.benutzer.id,
      { totpGeheimnis: encryptSecret(geheimnis, settings().settingsKey).toString('base64') },
      KONTO_MS,
    );
    event.cookies.set(KONTO_COOKIE, token, cookieOptions(KONTO_MS / 1000));
    return {
      totpEinrichten: {
        qr: totpQrDataUrl(
          totpUri(geheimnis, a.sitzung.benutzer.email ?? a.sitzung.benutzer.anzeigename),
        ),
        geheimnis: geheimnis.replace(/(.{4})/g, '$1 ').trim(),
      },
    };
  },

  totpBestaetigen: async (event) => {
    const a = requireLogin(event.locals);
    const nein = nurLokal(a);
    if (nein) return nein;
    const pool = getPool();
    const cookie = event.cookies.get(KONTO_COOKIE);
    const vorgang = await loadVorgang<{ totpGeheimnis: string }>(pool, cookie, 'konto');
    if (!vorgang || vorgang.benutzerId !== a.sitzung.benutzer.id || !vorgang.daten.totpGeheimnis) {
      return fail(410, { fehler: 'Die Einrichtung hat zu lange gedauert. Starte sie neu.' });
    }
    const box = Buffer.from(vorgang.daten.totpGeheimnis, 'base64');
    const code = normaliseCode((await event.request.formData()).get('code'));
    const schritt = await checkTotp(decryptSecret(box, settings().settingsKey), code, 0);
    if (schritt === null) {
      const geheimnis = decryptSecret(box, settings().settingsKey);
      return fail(400, {
        fehler: 'Der Code stimmt nicht. Gib den aktuellen Code aus der App ein.',
        totpEinrichten: {
          qr: totpQrDataUrl(
            totpUri(geheimnis, a.sitzung.benutzer.email ?? a.sitzung.benutzer.anzeigename),
          ),
          geheimnis: geheimnis.replace(/(.{4})/g, '$1 ').trim(),
        },
      });
    }
    try {
      await addTotp(pool, handelnd(a), box, schritt, clientIp(event));
    } catch (err) {
      if (err instanceof KontoFehler) return fail(400, { fehler: err.message });
      throw err;
    }
    await deleteVorgang(pool, cookie);
    event.cookies.delete(KONTO_COOKIE, cookieOptions());
    return { toast: 'Authenticator-App eingerichtet.' };
  },

  entfernen: async (event) => {
    const a = requireLogin(event.locals);
    const nein = nurLokal(a);
    if (nein) return nein;
    const form = await event.request.formData();
    const art = String(form.get('art') ?? '');
    const id = String(form.get('id') ?? '');
    try {
      if (art === 'totp') {
        await removeFaktor(getPool(), handelnd(a), { art: 'totp' }, clientIp(event));
      } else if (art === 'passkey' && z.string().min(16).max(1366).safeParse(id).success) {
        await removeFaktor(getPool(), handelnd(a), { art: 'passkey', id }, clientIp(event));
      } else {
        return fail(400, { fehler: 'Diesen Faktor gibt es nicht.' });
      }
    } catch (err) {
      if (err instanceof KontoFehler) return fail(400, { fehler: err.message });
      throw err;
    }
    return { toast: art === 'totp' ? 'Authenticator-App entfernt.' : 'Passkey entfernt.' };
  },
};
