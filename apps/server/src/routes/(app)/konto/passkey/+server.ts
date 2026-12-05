import { error, json } from '@sveltejs/kit';
import type { RegistrationResponseJSON } from '@simplewebauthn/server';
import { addPasskey } from '#lib/server/auth/konto.ts';
import { loadPasskeys } from '#lib/server/auth/local.ts';
import { isSameOrigin } from '#lib/server/auth/login.ts';
import { KONTO_COOKIE, cookieOptions } from '#lib/server/auth/sessions.ts';
import { createVorgang, deleteVorgang, loadVorgang } from '#lib/server/auth/vorgaenge.ts';
import {
  registrationOptions,
  relyingParty,
  verifyRegistration,
} from '#lib/server/auth/webauthn.ts';
import { getPool } from '#lib/server/db/pool.ts';
import { handelnd, requireLogin } from '#lib/server/guard.ts';
import { clientIp } from '#lib/server/request.ts';
import { settings } from '#lib/server/settings.ts';
import type { RequestHandler } from './$types';

const KONTO_MS = 10 * 60_000;

/** Adds another passkey to the own local account. */
export const POST: RequestHandler = async (event) => {
  if (!isSameOrigin(event.request, event.url)) error(403, 'Ungültige Anfrage.');
  const a = requireLogin(event.locals);
  const b = a.sitzung.benutzer;
  if (b.art !== 'lokal' || !b.email) error(400, 'Nur für lokale Konten.');
  const pool = getPool();
  const rp = relyingParty(settings().publicUrl);
  const body = (await event.request.json().catch(() => null)) as
    | { schritt: 'optionen' }
    | { schritt: 'pruefen'; antwort: RegistrationResponseJSON; name?: string }
    | null;

  if (body?.schritt === 'optionen') {
    const options = await registrationOptions(
      rp,
      { id: b.id, email: b.email, anzeigename: b.anzeigename },
      await loadPasskeys(pool, b.id),
    );
    await deleteVorgang(pool, event.cookies.get(KONTO_COOKIE));
    const token = await createVorgang(
      pool,
      'konto',
      b.id,
      { challenge: options.challenge },
      KONTO_MS,
    );
    event.cookies.set(KONTO_COOKIE, token, cookieOptions(KONTO_MS / 1000));
    return json(options);
  }
  if (body?.schritt === 'pruefen' && body.antwort) {
    const cookie = event.cookies.get(KONTO_COOKIE);
    const vorgang = await loadVorgang<{ challenge?: string }>(pool, cookie, 'konto');
    await deleteVorgang(pool, cookie);
    event.cookies.delete(KONTO_COOKIE, cookieOptions());
    if (!vorgang?.daten.challenge || vorgang.benutzerId !== b.id) {
      return json(
        { fehler: 'Das hat zu lange gedauert. Versuche es noch einmal.' },
        { status: 410 },
      );
    }
    const passkey = await verifyRegistration(rp, body.antwort, vorgang.daten.challenge).catch(
      (err: unknown) => {
        console.error('Passkey-Registrierung abgelehnt:', err instanceof Error ? err.message : err);
        return null;
      },
    );
    if (!passkey)
      return json({ fehler: 'Der Passkey konnte nicht eingerichtet werden.' }, { status: 400 });
    const name = (body.name ?? '').trim().slice(0, 80) || 'Passkey';
    await addPasskey(pool, handelnd(a), passkey, name, clientIp(event));
    return json({ ok: true });
  }
  error(400, 'Ungültige Anfrage.');
};
