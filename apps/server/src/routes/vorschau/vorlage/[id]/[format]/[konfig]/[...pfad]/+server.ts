// Page „Inhalte › Vorlagen“: the player UI shows one template slide as set on the page.
import { error } from '@sveltejs/kit';
import { vorschauGet, vorschauPost } from '#lib/server/vorschau-route.ts';
import { konfigLesen, vorlagenManifest } from '#lib/server/vorlagen-vorschau.ts';
import type { RequestHandler } from './$types';

function konfig(text: string) {
  const k = konfigLesen(text);
  if (!k) error(404, 'Nicht gefunden.');
  return k;
}

export const GET: RequestHandler = (event) => {
  const k = konfig(event.params.konfig);
  return vorschauGet(event, event.params, (c, id, format) => vorlagenManifest(c, id, format, k));
};

export const POST: RequestHandler = (event) => {
  konfig(event.params.konfig);
  return vorschauPost(event, event.params);
};
