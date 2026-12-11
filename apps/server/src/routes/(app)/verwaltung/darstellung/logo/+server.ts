import { error } from '@sveltejs/kit';
import { darstellungLaden } from '#lib/server/darstellung.ts';
import { dateiAntwort } from '#lib/server/datei-antwort.ts';
import { mitKontext, requireRight } from '#lib/server/guard.ts';
import { dateiPfad, medienPfad } from '#lib/server/medien/ablage.ts';
import type { RequestHandler } from './$types';

// The converted logo (WebP) for the preview on Verwaltung › Darstellung. Only the IT.
export const GET: RequestHandler = async ({ locals, request }) => {
  const a = requireRight(locals, 'verwaltung');
  const root = medienPfad();
  if (!root) error(404, 'Nicht gefunden.');
  const datei = await mitKontext(a, async (c) => {
    const sha = (await darstellungLaden(c)).logo?.datei;
    if (!sha) return null;
    const r = await c.query<{ groesse: string }>(
      "SELECT groesse::text AS groesse FROM dateien WHERE sha256 = $1 AND mime = 'image/webp'",
      [sha],
    );
    return r.rows[0]
      ? { sha256: sha, mime: 'image/webp', groesse: Number(r.rows[0].groesse) }
      : null;
  });
  if (!datei) error(404, 'Nicht gefunden.');
  return dateiAntwort(dateiPfad(root, datei.sha256), datei, request, {
    'X-Content-Type-Options': 'nosniff',
  });
};
