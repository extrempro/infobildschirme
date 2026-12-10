import { json } from '@sveltejs/kit';
import { z } from 'zod';
import { serverCa } from '#lib/server/ca/instance.ts';
import { getPool } from '#lib/server/db/pool.ts';
import { ErneuerungsFehler, zertifikatErneuern } from '#lib/server/geraet.ts';
import { erneuerungLimit } from '#lib/server/ratelimit.ts';
import { clientIp } from '#lib/server/request.ts';
import { settings } from '#lib/server/settings.ts';
import type { RequestHandler } from './$types';

const schema = z.object({
  zertifikat: z.string().min(100).max(8000),
  csr: z.string().min(100).max(8000),
  geraetekennung: z.string().regex(/^[0-9a-fA-F]{64}$/),
  zeit: z.string().max(40),
  signatur: z.base64().max(200),
});

/**
 * Renewal of the device certificate by the agent (spec 6.1). No login: the agent proves the
 * possession of its current key with a signature; TLS ends at the reverse proxy.
 */
export const POST: RequestHandler = async (event) => {
  const ca = settings().ca;
  if (!ca) return json({ fehler: 'Zertifikate sind nicht eingerichtet.' }, { status: 503 });
  const ip = clientIp(event);
  if (!erneuerungLimit.hit(`ip:${ip}`)) {
    return json({ fehler: 'Zu viele Anfragen.' }, { status: 429 });
  }
  const parsed = schema.safeParse(await event.request.json().catch(() => null));
  if (!parsed.success) return json({ fehler: 'Ungültige Anfrage.' }, { status: 400 });
  try {
    const r = await zertifikatErneuern(getPool(), await serverCa(), ca.intermediateCertPem, {
      ...parsed.data,
      ip,
    });
    return json({ zertifikat: r.zertifikat, gueltigBis: r.gueltigBis.toISOString() });
  } catch (err) {
    if (err instanceof ErneuerungsFehler) {
      return json({ fehler: err.message }, { status: err.status });
    }
    throw err;
  }
};
