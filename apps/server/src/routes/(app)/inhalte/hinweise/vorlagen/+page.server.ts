import { HINWEIS_TEXT_MAX, HINWEIS_TITEL_MAX } from '@infobildschirme/manifest';
import { fail } from '@sveltejs/kit';
import { z } from 'zod';
import { bereicheMit } from '#lib/server/auth/rights.ts';
import { handelnd, mitInhaltsKontext, requireRight } from '#lib/server/guard.ts';
import {
  SYMBOL_NAME,
  VORLAGEN_MAX,
  vorlageLoeschen,
  vorlagenLaden,
  vorlagePruefen,
  vorlageSpeichern,
} from '#lib/server/hinweise.ts';
import { InhaltFehler } from '#lib/server/inhalte.ts';
import { clientIp } from '#lib/server/request.ts';
import type { Actions, PageServerLoad } from './$types';

// Templates for notes (spec 7.4): the editors keep them, everyone writing notes starts from them.
export const load: PageServerLoad = async ({ locals }) => {
  const a = requireRight(locals, 'inhalte');
  const ids = new Set(bereicheMit(a.zugriff, 'hinweise'));
  const vorlagen = (await mitInhaltsKontext(a, (c) => vorlagenLaden(c))).filter((v) =>
    ids.has(v.bereich_id),
  );
  return {
    vorlagen,
    bereiche: a.zugriff.bereiche
      .filter((b) => ids.has(b.id))
      .map((b) => ({ id: b.id, name: b.name })),
    symbole: SYMBOL_NAME,
    titelMax: HINWEIS_TITEL_MAX,
    textMax: HINWEIS_TEXT_MAX,
    vorlagenMax: VORLAGEN_MAX,
  };
};

export const actions: Actions = {
  anlegen: async (event) => {
    const a = requireRight(event.locals, 'inhalte');
    const r = vorlagePruefen(await event.request.formData());
    if (!r.ok) return fail(400, { form: 'neu', feld: r.feld, fehler: r.fehler, werte: r.werte });
    if (!bereicheMit(a.zugriff, 'hinweise').includes(r.vorlage.bereich)) {
      return fail(400, {
        form: 'neu',
        feld: 'bereich',
        fehler: 'Wähle einen Bereich.',
        werte: { ...r.vorlage, text: r.vorlage.text ?? '', symbol: r.vorlage.symbol ?? '' },
      });
    }
    try {
      await mitInhaltsKontext(a, (c) =>
        vorlageSpeichern(c, null, r.vorlage, handelnd(a), clientIp(event)),
      );
    } catch (err) {
      if (err instanceof InhaltFehler) {
        return fail(400, {
          form: 'neu',
          feld: null,
          fehler: err.message,
          werte: { ...r.vorlage, text: r.vorlage.text ?? '', symbol: r.vorlage.symbol ?? '' },
        });
      }
      throw err;
    }
    return { form: 'neu', toast: `Textvorlage „${r.vorlage.titel}“ angelegt.` };
  },
  loeschen: async (event) => {
    const a = requireRight(event.locals, 'inhalte');
    const id = String((await event.request.formData()).get('id') ?? '');
    if (!z.uuid().safeParse(id).success)
      return fail(400, { fehler: 'Diese Textvorlage gibt es nicht.' });
    try {
      const titel = await mitInhaltsKontext(a, (c) =>
        vorlageLoeschen(c, id, handelnd(a), clientIp(event)),
      );
      return { toast: `Textvorlage „${titel}“ gelöscht.` };
    } catch (err) {
      if (err instanceof InhaltFehler) return fail(400, { fehler: err.message });
      throw err;
    }
  },
};
