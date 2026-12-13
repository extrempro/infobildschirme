import { HINWEIS_TEXT_MAX, HINWEIS_TITEL_MAX } from '@infobildschirme/manifest';
import { error, fail, redirect } from '@sveltejs/kit';
import { z } from 'zod';
import { nurSchmal } from '#lib/server/auth/rights.ts';
import { handelnd, mitHinweisKontext, requireRight } from '#lib/server/guard.ts';
import {
  heuteOrt,
  HINWEIS_TAGE_MAX,
  hinweisAnlegen,
  hinweisPlaylists,
  hinweisPruefen,
  plusTage,
  SYMBOL_NAME,
} from '#lib/server/hinweise.ts';
import { InhaltFehler } from '#lib/server/inhalte.ts';
import { clientIp } from '#lib/server/request.ts';
import type { Actions, PageServerLoad } from './$types';

function playlistId(url: URL): string {
  const id = url.searchParams.get('playlist') ?? '';
  if (!z.uuid().safeParse(id).success) error(404, 'Diese Playlist gibt es nicht.');
  return id;
}

export const load: PageServerLoad = async ({ locals, url }) => {
  const a = requireRight(locals, 'hinweise');
  const id = playlistId(url);
  const p = (await mitHinweisKontext(a, (c) => hinweisPlaylists(c))).find((x) => x.id === id);
  if (!p) error(404, 'Diese Playlist ist nicht für Hinweise freigegeben.');
  const heute = heuteOrt();
  return {
    playlist: { id: p.id, name: p.name },
    heute,
    bisMax: plusTage(heute, HINWEIS_TAGE_MAX),
    werte: {
      titel: '',
      text: '',
      symbol: '',
      bis: plusTage(heute, 7),
      ausrichtung: 'links',
      senkrecht: 'mitte',
    },
    symbole: SYMBOL_NAME,
    titelMax: HINWEIS_TITEL_MAX,
    textMax: HINWEIS_TEXT_MAX,
    nurSchmal: nurSchmal(a.zugriff) !== null,
  };
};

export const actions: Actions = {
  default: async (event) => {
    const a = requireRight(event.locals, 'hinweise');
    const id = playlistId(event.url);
    const r = hinweisPruefen(await event.request.formData());
    if (!r.ok) return fail(400, { feld: r.feld, fehler: r.fehler, werte: r.werte });
    try {
      await mitHinweisKontext(a, (c) =>
        hinweisAnlegen(c, id, r.hinweis, handelnd(a), clientIp(event)),
      );
    } catch (err) {
      if (err instanceof InhaltFehler)
        return fail(400, { feld: null, fehler: err.message, werte: null });
      throw err;
    }
    redirect(303, '/inhalte/hinweise?gespeichert=neu');
  },
};
