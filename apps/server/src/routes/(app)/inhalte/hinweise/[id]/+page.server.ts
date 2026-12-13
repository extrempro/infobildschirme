import { HINWEIS_TEXT_MAX, HINWEIS_TITEL_MAX } from '@infobildschirme/manifest';
import { error, fail, redirect } from '@sveltejs/kit';
import { z } from 'zod';
import { nurSchmal } from '#lib/server/auth/rights.ts';
import { handelnd, mitHinweisKontext, requireRight } from '#lib/server/guard.ts';
import {
  getHinweis,
  heuteOrt,
  HINWEIS_TAGE_MAX,
  hinweisAendern,
  hinweisPruefen,
  plusTage,
  SYMBOL_NAME,
} from '#lib/server/hinweise.ts';
import { InhaltFehler } from '#lib/server/inhalte.ts';
import { clientIp } from '#lib/server/request.ts';
import type { Actions, PageServerLoad } from './$types';

function hinweisId(params: { id: string }): string {
  if (!z.uuid().safeParse(params.id).success) error(404, 'Diesen Hinweis gibt es nicht.');
  return params.id;
}

export const load: PageServerLoad = async ({ locals, params }) => {
  const a = requireRight(locals, 'hinweise');
  const h = await mitHinweisKontext(a, (c) => getHinweis(c, hinweisId(params)));
  if (!h) error(404, 'Diesen Hinweis gibt es nicht.');
  const heute = heuteOrt();
  return {
    hinweis: { id: h.id, playlist: h.playlist, titel: h.titel, abgelaufen: h.bis < heute },
    heute,
    bisMax: plusTage(heute, HINWEIS_TAGE_MAX),
    werte: {
      titel: h.titel,
      text: h.text ?? '',
      symbol: h.symbol ?? '',
      bis: h.bis,
      ausrichtung: h.ausrichtung,
      senkrecht: h.senkrecht,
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
    const id = hinweisId(event.params);
    const r = hinweisPruefen(await event.request.formData());
    if (!r.ok) return fail(400, { feld: r.feld, fehler: r.fehler, werte: r.werte });
    try {
      await mitHinweisKontext(a, (c) =>
        hinweisAendern(c, id, r.hinweis, handelnd(a), clientIp(event)),
      );
    } catch (err) {
      if (err instanceof InhaltFehler)
        return fail(400, { feld: null, fehler: err.message, werte: null });
      throw err;
    }
    redirect(303, '/inhalte/hinweise?gespeichert=geaendert');
  },
};
