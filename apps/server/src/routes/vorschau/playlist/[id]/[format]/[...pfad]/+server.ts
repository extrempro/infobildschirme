// Preview in the playlist assistant (spec 7.2): the player UI plays one playlist all the time.
import { vorschauGet, vorschauPost } from '#lib/server/vorschau-route.ts';
import { playlistManifest } from '#lib/server/vorschau.ts';
import type { RequestHandler } from './$types';

export const GET: RequestHandler = (event) => vorschauGet(event, event.params, playlistManifest);

export const POST: RequestHandler = (event) => vorschauPost(event, event.params);
