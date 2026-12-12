// Preview of a wayfinding view (from 0.57.0) for all screens („alle“) or one screen with its
// differences. The version follows every switching, so the player UI reloads the manifest.
import { createHash } from 'node:crypto';
import { error } from '@sveltejs/kit';
import { z } from 'zod';
import { INHALTE, vorschauGet, vorschauPost } from '#lib/server/vorschau-route.ts';
import { wegweiserManifest } from '#lib/server/vorschau.ts';
import type { RequestHandler } from './$types';

function bildschirm(p: string): string | null {
  if (p === 'alle') return null;
  if (!z.uuid().safeParse(p).success) error(404, 'Nicht gefunden.');
  return p;
}

export const GET: RequestHandler = (event) => {
  const b = bildschirm(event.params.bildschirm);
  return vorschauGet(event, event.params, (c, id, format) => wegweiserManifest(c, id, b, format), {
    ...INHALTE,
    version: async (c, id) => {
      const m = await wegweiserManifest(c, id, b, 'quer');
      return m
        ? createHash('sha256').update(JSON.stringify(m.wegweiser)).digest('hex').slice(0, 16)
        : null;
    },
  });
};

export const POST: RequestHandler = (event) => vorschauPost(event, event.params);
