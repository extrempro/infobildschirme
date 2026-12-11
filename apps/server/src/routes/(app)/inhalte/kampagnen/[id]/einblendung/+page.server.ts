import { redirect } from '@sveltejs/kit';
import { EINBLENDUNG_MAX, einblendungAusTerminen } from '@infobildschirme/manifest';
import { handelnd, mitInhaltsKontext } from '#lib/server/guard.ts';
import { alsFormFehler, kampagneLaden, kopf } from '#lib/server/kampagnen-seite.ts';
import {
  einblendungSchema,
  einblendungSpeichern,
  termineFuerEinblendung,
} from '#lib/server/kampagnen.ts';
import { kartenstatus } from '#lib/server/manifest/bauen.ts';
import { clientIp } from '#lib/server/request.ts';
import type { Actions, PageServerLoad } from './$types';

// Step 3 (spec 7.5): strip under the trailer – from the dates, own text or none.
export const load: PageServerLoad = async ({ locals, params }) => {
  const { a, k } = await kampagneLaden(locals, params);
  const termine = (
    await mitInhaltsKontext(a, (c) => termineFuerEinblendung(c, k.produktion_id))
  ).map((t) => ({
    beginn: t.beginn,
    terminart: t.terminart,
    kartenstatus: kartenstatus(t.kartenstatus_roh),
  }));
  const jetzt = new Date();
  return {
    kampagne: kopf(k),
    max: EINBLENDUNG_MAX,
    vorschau: {
      mit: einblendungAusTerminen(termine, jetzt, true),
      ohne: einblendungAusTerminen(termine, jetzt, false),
    },
    werte: {
      einblendung: k.einblendung,
      text: k.einblendung_text ?? '',
      kartenstatus: k.kartenstatus,
    },
  };
};

export const actions: Actions = {
  default: async (event) => {
    const { a, k } = await kampagneLaden(event.locals, event.params);
    const form = await event.request.formData();
    try {
      const e = einblendungSchema.parse({
        einblendung: String(form.get('einblendung') ?? ''),
        text: String(form.get('text') ?? ''),
        kartenstatus: form.get('kartenstatus') === 'ja',
      });
      await mitInhaltsKontext(a, (c) =>
        einblendungSpeichern(c, k.id, e, handelnd(a), clientIp(event)),
      );
    } catch (err) {
      return alsFormFehler(err);
    }
    redirect(303, `/inhalte/kampagnen/${k.id}/verteilung`);
  },
};
