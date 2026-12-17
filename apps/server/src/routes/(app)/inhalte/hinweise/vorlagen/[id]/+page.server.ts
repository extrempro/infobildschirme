import { HINWEIS_TEXT_MAX, HINWEIS_TITEL_MAX } from '@infobildschirme/manifest';
import { error, fail, redirect } from '@sveltejs/kit';
import { z } from 'zod';
import { handelnd, mitInhaltsKontext, requireRight } from '#lib/server/guard.ts';
import {
  SYMBOL_NAME,
  vorlageLaden,
  vorlagePruefen,
  vorlageSpeichern,
} from '#lib/server/hinweise.ts';
import { InhaltFehler } from '#lib/server/inhalte.ts';
import { clientIp } from '#lib/server/request.ts';
import type { Actions, PageServerLoad } from './$types';

function vorlageId(params: { id: string }): string {
  if (!z.uuid().safeParse(params.id).success) error(404, 'Diese Textvorlage gibt es nicht.');
  return params.id;
}

export const load: PageServerLoad = async ({ locals, params }) => {
  const a = requireRight(locals, 'inhalte');
  const v = await mitInhaltsKontext(a, (c) => vorlageLaden(c, vorlageId(params)));
  if (!v) error(404, 'Diese Textvorlage gibt es nicht.');
  return {
    vorlage: v,
    werte: { titel: v.titel, text: v.text ?? '', symbol: v.symbol ?? '', bereich: v.bereich_id },
    symbole: SYMBOL_NAME,
    titelMax: HINWEIS_TITEL_MAX,
    textMax: HINWEIS_TEXT_MAX,
  };
};

export const actions: Actions = {
  default: async (event) => {
    const a = requireRight(event.locals, 'inhalte');
    const id = vorlageId(event.params);
    const r = vorlagePruefen(await event.request.formData());
    if (!r.ok) return fail(400, { feld: r.feld, fehler: r.fehler, werte: r.werte });
    const werte = { ...r.vorlage, text: r.vorlage.text ?? '', symbol: r.vorlage.symbol ?? '' };
    try {
      await mitInhaltsKontext(a, async (c) => {
        const alt = await vorlageLaden(c, id);
        if (!alt) throw new InhaltFehler('Diese Textvorlage gibt es nicht mehr.');
        await vorlageSpeichern(
          c,
          id,
          { ...r.vorlage, bereich: alt.bereich_id },
          handelnd(a),
          clientIp(event),
        );
      });
    } catch (err) {
      if (err instanceof InhaltFehler) return fail(400, { feld: null, fehler: err.message, werte });
      throw err;
    }
    redirect(303, '/inhalte/hinweise/vorlagen?gespeichert=1');
  },
};
