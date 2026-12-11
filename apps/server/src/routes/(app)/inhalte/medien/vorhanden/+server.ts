// Check before the upload (spec 7.1): is this file already a medium of the area? The browser
// sends the SHA-256 of the file; the upload checks again on the server.
import { json } from '@sveltejs/kit';
import { z } from 'zod';
import { inhaltsBereiche } from '#lib/server/auth/rights.ts';
import { mitInhaltsKontext, requireRight } from '#lib/server/guard.ts';
import { vorhandenesMedium } from '#lib/server/inhalte.ts';
import type { RequestHandler } from './$types';

const params = z.object({ bereich: z.uuid(), sha256: z.string().regex(/^[0-9a-f]{64}$/) });

export const GET: RequestHandler = async ({ locals, url }) => {
  const a = requireRight(locals, 'inhalte');
  const p = params.safeParse({
    bereich: url.searchParams.get('bereich'),
    sha256: url.searchParams.get('sha256'),
  });
  if (!p.success || !inhaltsBereiche(a.zugriff).includes(p.data.bereich)) {
    return json({ vorhanden: null }, { status: 400 });
  }
  const vorhanden = await mitInhaltsKontext(a, (c) =>
    vorhandenesMedium(c, p.data.bereich, p.data.sha256),
  );
  return json({ vorhanden });
};
