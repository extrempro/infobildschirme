// Live preview of a draft on the page editor (from 0.55.0): only the person who sent the
// draft sees it; the version follows every change so the player UI reloads the manifest.
import { INHALTE, vorschauGet, vorschauPost } from '#lib/server/vorschau-route.ts';
import { requireRight } from '#lib/server/guard.ts';
import { entwuerfe } from '#lib/server/seiten-entwurf.ts';
import { seiteManifestAus } from '#lib/server/vorschau.ts';
import type { RequestHandler } from './$types';

export const GET: RequestHandler = (event) => {
  const a = requireRight(event.locals, 'inhalte');
  const e = entwuerfe.holen(event.params.id, a.sitzung.benutzer.id);
  return vorschauGet(
    event,
    event.params,
    (c, id, format) =>
      e
        ? seiteManifestAus(
            c,
            id,
            { bereich_id: e.bereichId, raster: e.raster, zonen: e.zonen, dauer_ms: e.dauer_ms },
            format,
          )
        : Promise.resolve(null),
    { ...INHALTE, version: () => Promise.resolve(e ? `entwurf-${e.version}` : null) },
  );
};

export const POST: RequestHandler = (event) => vorschauPost(event, event.params);
