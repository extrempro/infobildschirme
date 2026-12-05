// Delivers a variant of a medium (preview, landscape, portrait) to the admin UI. Access via
// Row Level Security of the content context; ETag = checksum, single byte ranges for video.
import { error } from '@sveltejs/kit';
import { createReadStream } from 'node:fs';
import { Readable } from 'node:stream';
import { z } from 'zod';
import { mitInhaltsKontext, requireRight } from '#lib/server/guard.ts';
import { variantenDatei } from '#lib/server/inhalte.ts';
import { dateiPfad, medienPfad } from '#lib/server/medien/ablage.ts';
import type { RequestHandler } from './$types';

const ARTEN = ['quer', 'hoch', 'vorschau'] as const;

export const GET: RequestHandler = async ({ locals, params, request }) => {
  const a = requireRight(locals, 'inhalte');
  const art = ARTEN.find((x) => x === params.art);
  if (!art || !z.uuid().safeParse(params.id).success) error(404, 'Nicht gefunden.');
  const root = medienPfad();
  if (!root) error(404, 'Nicht gefunden.');
  const datei = await mitInhaltsKontext(a, (c) => variantenDatei(c, params.id, art));
  if (!datei) error(404, 'Nicht gefunden.');

  const etag = `"${datei.sha256}"`;
  const kopf: Record<string, string> = {
    'Content-Type': datei.mime,
    'Cache-Control': 'private, no-cache',
    ETag: etag,
    'Accept-Ranges': 'bytes',
    'Content-Disposition': 'inline',
  };
  if (request.headers.get('if-none-match') === etag) {
    return new Response(null, { status: 304, headers: kopf });
  }
  const pfad = dateiPfad(root, datei.sha256);
  const bereich = /^bytes=(\d*)-(\d*)$/.exec(request.headers.get('range') ?? '');
  if (bereich && (bereich[1] || bereich[2])) {
    const groesse = datei.groesse;
    let start = bereich[1] ? Number(bereich[1]) : groesse - Number(bereich[2]);
    let ende = bereich[1] && bereich[2] ? Number(bereich[2]) : groesse - 1;
    start = Math.max(0, start);
    ende = Math.min(ende, groesse - 1);
    if (start > ende || start >= groesse) {
      return new Response(null, {
        status: 416,
        headers: { ...kopf, 'Content-Range': `bytes */${groesse}` },
      });
    }
    return new Response(
      Readable.toWeb(createReadStream(pfad, { start, end: ende })) as ReadableStream,
      {
        status: 206,
        headers: {
          ...kopf,
          'Content-Range': `bytes ${start}-${ende}/${groesse}`,
          'Content-Length': String(ende - start + 1),
        },
      },
    );
  }
  return new Response(Readable.toWeb(createReadStream(pfad)) as ReadableStream, {
    headers: { ...kopf, 'Content-Length': String(datei.groesse) },
  });
};
