// Response with a stored file: ETag = checksum, single byte ranges (videos seek with them).
import { createReadStream } from 'node:fs';
import { Readable } from 'node:stream';

export function dateiAntwort(
  pfad: string,
  datei: { sha256: string; mime: string; groesse: number },
  request: Request,
  extra: Record<string, string> = {},
): Response {
  const etag = `"${datei.sha256}"`;
  const kopf: Record<string, string> = {
    'Content-Type': datei.mime,
    'Cache-Control': 'private, no-cache',
    ETag: etag,
    'Accept-Ranges': 'bytes',
    'Content-Disposition': 'inline',
    ...extra,
  };
  if (request.headers.get('if-none-match') === etag) {
    return new Response(null, { status: 304, headers: kopf });
  }
  const groesse = datei.groesse;
  const bereich = /^bytes=(\d*)-(\d*)$/.exec(request.headers.get('range') ?? '');
  if (bereich && (bereich[1] || bereich[2])) {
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
    headers: { ...kopf, 'Content-Length': String(groesse) },
  });
}
