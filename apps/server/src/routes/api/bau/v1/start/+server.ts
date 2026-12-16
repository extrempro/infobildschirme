import { json } from '@sveltejs/kit';
import { auftraegeVerwaist } from '#lib/server/bau.ts';
import { bauDb, bauZugang } from '#lib/server/bau-api.ts';
import type { RequestHandler } from './$types';

/**
 * The build service reports its start (0.122.0): jobs still marked as running were interrupted
 * by a restart and are ended with a note instead of waiting 3 hours.
 */
export const POST: RequestHandler = async (event) => {
  bauZugang(event);
  return json({ abgebrochen: await bauDb((c) => auftraegeVerwaist(c)) });
};
