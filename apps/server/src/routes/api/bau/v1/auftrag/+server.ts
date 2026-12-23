import { json } from '@sveltejs/kit';
import { auftragHolen } from '#lib/server/bau.ts';
import { bauDb, bauZugang } from '#lib/server/bau-api.ts';
import type { RequestHandler } from './$types';

/** The build service asks for work (spec 6.6): 204 without a job, else the job. */
export const POST: RequestHandler = async (event) => {
  bauZugang(event);
  const a = await bauDb((c) => auftragHolen(c));
  if (!a) return new Response(null, { status: 204 });
  return json({
    id: a.id,
    version: a.version,
    update: a.mit_update,
    installer: a.mit_installer,
    agent: a.mit_agent,
  });
};
