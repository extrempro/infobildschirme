// Download of the original file of a medium (from 0.85.0), with its name as file name.
import { error } from '@sveltejs/kit';
import { createReadStream } from 'node:fs';
import { Readable } from 'node:stream';
import { z } from 'zod';
import { mitInhaltsKontext, requireRight } from '#lib/server/guard.ts';
import { originalDatei } from '#lib/server/inhalte.ts';
import { dateiname } from '#lib/server/medien-liste.ts';
import { dateiPfad, medienPfad } from '#lib/server/medien/ablage.ts';
import type { RequestHandler } from './$types';

export const GET: RequestHandler = async ({ locals, params }) => {
  const a = requireRight(locals, 'inhalte');
  if (!z.uuid().safeParse(params.id).success) error(404, 'Nicht gefunden.');
  const root = medienPfad();
  if (!root) error(404, 'Nicht gefunden.');
  const d = await mitInhaltsKontext(a, (c) => originalDatei(c, params.id));
  if (!d) error(404, 'Nicht gefunden.');
  const name = dateiname(d.name, d.mime);
  return new Response(
    Readable.toWeb(createReadStream(dateiPfad(root, d.sha256))) as ReadableStream,
    {
      headers: {
        'Content-Type': d.mime,
        'Content-Length': String(d.groesse),
        'Content-Disposition': `attachment; filename*=UTF-8''${encodeURIComponent(name)}`,
        'Cache-Control': 'private, no-cache',
        'X-Content-Type-Options': 'nosniff',
      },
    },
  );
};
