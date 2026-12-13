import { error, json } from '@sveltejs/kit';
import { z } from 'zod';
import { auftragBeenden } from '#lib/server/bau.ts';
import { bauDb, bauZugang } from '#lib/server/bau-api.ts';
import { medienPfad } from '#lib/server/medien/ablage.ts';
import { limitFromEnv } from '#lib/server/ratelimit.ts';
import type { RequestHandler } from './$types';

const schema = z.strictObject({ ok: z.boolean(), meldung: z.string().max(300).optional() });

/**
 * End of a build: the files lie in BAU_AUSGABE under their fixed names. The update package
 * goes into the usual check, the stick stays for download.
 */
export const POST: RequestHandler = async (event) => {
  const { ausgabe } = bauZugang(event);
  if (!z.uuid().safeParse(event.params.id).success) error(404, 'Nicht gefunden.');
  const p = schema.safeParse(await event.request.json().catch(() => null));
  if (!p.success) error(400, 'Ungültige Anfrage.');
  const ok = await bauDb((c) =>
    auftragBeenden(c, event.params.id, p.data, {
      ausgabe,
      medien: medienPfad(),
      updateMaxBytes: limitFromEnv('UPDATE_MAX_MB', 4096) * 1024 * 1024,
    }),
  );
  if (!ok) error(409, 'Der Auftrag läuft nicht.');
  return json({ ok: true });
};
