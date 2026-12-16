import { error, json } from '@sveltejs/kit';
import { z } from 'zod';
import { auftragLaeuft } from '#lib/server/bau.ts';
import { bauDb, bauZugang } from '#lib/server/bau-api.ts';
import type { RequestHandler } from './$types';

/** Does the job still run? 409 once the IT cancelled it (0.122.0); the service then stops. */
export const POST: RequestHandler = async (event) => {
  bauZugang(event);
  if (!z.uuid().safeParse(event.params.id).success) error(404, 'Nicht gefunden.');
  if (!(await bauDb((c) => auftragLaeuft(c, event.params.id))))
    error(409, 'Der Auftrag läuft nicht.');
  return json({ ok: true });
};
