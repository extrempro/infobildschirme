// Preview of the time travel (spec 9.1): the player UI with the schedule of a group.
import { vorschauGet, vorschauPost } from '#lib/server/vorschau-route.ts';
import { vorschauManifest } from '#lib/server/vorschau.ts';
import type { RequestHandler } from './$types';

export const GET: RequestHandler = (event) =>
  vorschauGet(event, { ...event.params, id: event.params.gruppe }, vorschauManifest);

export const POST: RequestHandler = (event) =>
  vorschauPost(event, { ...event.params, id: event.params.gruppe });
