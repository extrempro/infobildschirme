import { error, json } from '@sveltejs/kit';
import { z } from 'zod';
import { logAnhaengen } from '#lib/server/bau.ts';
import { bauDb, bauZugang } from '#lib/server/bau-api.ts';
import type { RequestHandler } from './$types';

const schema = z.strictObject({ zeilen: z.array(z.string().max(2000)).min(1).max(500) });

/** Log lines of a running build; 409 if the job does not run (any more). */
export const POST: RequestHandler = async (event) => {
  bauZugang(event);
  if (!z.uuid().safeParse(event.params.id).success) error(404, 'Nicht gefunden.');
  const p = schema.safeParse(await event.request.json().catch(() => null));
  if (!p.success) error(400, 'Ungültige Anfrage.');
  const ok = await bauDb((c) => logAnhaengen(c, event.params.id, p.data.zeilen));
  if (!ok) error(409, 'Der Auftrag läuft nicht.');
  return json({ ok: true });
};
