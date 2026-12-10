import { json } from '@sveltejs/kit';
import { z } from 'zod';
import { getPool } from '#lib/server/db/pool.ts';
import { KopplungsFehler, requestPairing } from '#lib/server/kopplung.ts';
import { kopplungGeraetLimit, kopplungIpLimit } from '#lib/server/ratelimit.ts';
import { clientIp } from '#lib/server/request.ts';
import { settings } from '#lib/server/settings.ts';
import type { RequestHandler } from './$types';

const schema = z.object({
  code: z.string().max(20),
  csr: z.string().min(100).max(8000),
  geraetekennung: z.string().max(64),
});

/** Pairing request of an agent (spec 6.1, step 2). No login; TLS ends at the reverse proxy. */
export const POST: RequestHandler = async (event) => {
  if (!settings().ca)
    return json({ fehler: 'Koppeln ist noch nicht eingerichtet.' }, { status: 503 });
  const ip = clientIp(event);
  if (!kopplungIpLimit.hit(`ip:${ip}`))
    return json({ fehler: 'Zu viele Anfragen.' }, { status: 429 });
  const parsed = schema.safeParse(await event.request.json().catch(() => null));
  if (!parsed.success) return json({ fehler: 'Ungültige Anfrage.' }, { status: 400 });
  if (!kopplungGeraetLimit.hit(`geraet:${parsed.data.geraetekennung.toLowerCase()}`)) {
    return json({ fehler: 'Zu viele Anfragen.' }, { status: 429 });
  }
  try {
    const r = await requestPairing(getPool(), { ...parsed.data, ip }, settings().settingsKey);
    return json(
      { abholToken: r.abholToken, gueltigBis: r.gueltigBis.toISOString() },
      { status: 201 },
    );
  } catch (err) {
    if (err instanceof KopplungsFehler) {
      return json(
        { fehler: err.message, code: err.code },
        { status: err.code === 'code_vergeben' ? 409 : err.code === 'gesperrt' ? 403 : 400 },
      );
    }
    throw err;
  }
};
