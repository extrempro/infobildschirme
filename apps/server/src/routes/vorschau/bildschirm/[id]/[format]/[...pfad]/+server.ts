// Preview of one screen in the large view (spec 6.4): the player UI with the screen's current
// manifest; changes with every new manifest.
import { bildschirmManifest } from '#lib/server/grossansicht.ts';
import { BILDSCHIRM, vorschauGet, vorschauPost } from '#lib/server/vorschau-route.ts';
import type { RequestHandler } from './$types';

export const GET: RequestHandler = (event) =>
  vorschauGet(event, event.params, (c, id) => bildschirmManifest(c, id), BILDSCHIRM);

export const POST: RequestHandler = (event) => vorschauPost(event, event.params, BILDSCHIRM);
