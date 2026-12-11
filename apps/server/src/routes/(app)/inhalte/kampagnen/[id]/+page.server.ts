import { redirect } from '@sveltejs/kit';
import { handelnd, mitInhaltsKontext } from '#lib/server/guard.ts';
import { alsFormFehler, kampagneLaden, kopf } from '#lib/server/kampagnen-seite.ts';
import {
  grunddatenSchema,
  grunddatenSpeichern,
  produktionenFuerKampagne,
} from '#lib/server/kampagnen.ts';
import { clientIp } from '#lib/server/request.ts';
import type { Actions, PageServerLoad } from './$types';

// Campaign assistant, step 1 of an existing campaign.
export const load: PageServerLoad = async ({ locals, params }) => {
  const { a, k } = await kampagneLaden(locals, params);
  const produktionen = await mitInhaltsKontext(a, produktionenFuerKampagne);
  return {
    kampagne: kopf(k),
    produktionen,
    werte: { produktion: k.produktion_id, start: k.start, ende: k.ende ?? '' },
  };
};

export const actions: Actions = {
  default: async (event) => {
    const { a, k } = await kampagneLaden(event.locals, event.params);
    const form = await event.request.formData();
    try {
      const g = grunddatenSchema.parse({
        produktion: String(form.get('produktion') ?? ''),
        start: String(form.get('start') ?? ''),
        ende: String(form.get('ende') ?? ''),
      });
      await mitInhaltsKontext(a, (c) =>
        grunddatenSpeichern(c, k.id, g, handelnd(a), clientIp(event)),
      );
    } catch (err) {
      return alsFormFehler(err);
    }
    redirect(303, `/inhalte/kampagnen/${k.id}/material`);
  },
};
