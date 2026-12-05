import { json } from '@sveltejs/kit';
import { z } from 'zod';
import { getPool } from '#lib/server/db/pool.ts';
import { pickup } from '#lib/server/kopplung.ts';
import { abholLimit } from '#lib/server/ratelimit.ts';
import { clientIp } from '#lib/server/request.ts';
import { settings } from '#lib/server/settings.ts';
import type { RequestHandler } from './$types';

const schema = z.object({ abholToken: z.string().max(64) });

/**
 * The agent polls until the IT has confirmed. The certificate (with intermediate CA) is
 * handed out once, together with the root certificate and the gateway address.
 */
export const POST: RequestHandler = async (event) => {
  const ca = settings().ca;
  if (!ca) return json({ fehler: 'Koppeln ist noch nicht eingerichtet.' }, { status: 503 });
  if (!abholLimit.hit(`ip:${clientIp(event)}`))
    return json({ fehler: 'Zu viele Anfragen.' }, { status: 429 });
  const parsed = schema.safeParse(await event.request.json().catch(() => null));
  if (!parsed.success) return json({ fehler: 'Ungültige Anfrage.' }, { status: 400 });
  const r = await pickup(getPool(), parsed.data.abholToken);
  if (!r) return json({ fehler: 'Unbekannte Anfrage.' }, { status: 404 });
  switch (r.status) {
    case 'wartend':
      return json({ status: 'wartend' });
    case 'bestaetigt':
      return json({
        status: 'bestaetigt',
        zertifikat: r.zertifikat,
        wurzel: ca.rootCertPem,
        gateway: ca.gatewayUrl,
      });
    case 'abgelaufen':
      return json(
        { status: 'abgelaufen', fehler: 'Der Code ist abgelaufen. Zeige einen neuen an.' },
        { status: 410 },
      );
    default:
      return json({ status: 'abgelehnt' }, { status: 410 });
  }
};
