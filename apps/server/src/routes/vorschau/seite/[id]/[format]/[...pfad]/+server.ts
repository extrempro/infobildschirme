// Preview on the page editor (from 0.54.0): the player UI shows one page all the time.
import { vorschauGet, vorschauPost } from '#lib/server/vorschau-route.ts';
import { seiteManifest } from '#lib/server/vorschau.ts';
import type { RequestHandler } from './$types';

export const GET: RequestHandler = (event) => vorschauGet(event, event.params, seiteManifest);

export const POST: RequestHandler = (event) => vorschauPost(event, event.params);
