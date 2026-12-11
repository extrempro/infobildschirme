import { redirect } from '@sveltejs/kit';
import { handelnd, mitInhaltsKontext } from '#lib/server/guard.ts';
import { alsFormFehler, kampagneLaden, kopf } from '#lib/server/kampagnen-seite.ts';
import {
  gruppenFuerKampagne,
  HAEUFIGKEITEN,
  TAGESZEIT_TEXT,
  verteilungSchema,
  verteilungSpeichern,
} from '#lib/server/kampagnen.ts';
import { clientIp } from '#lib/server/request.ts';
import type { Actions, PageServerLoad } from './$types';

// Step 4 (spec 7.5): groups, frequency, time of day.
export const load: PageServerLoad = async ({ locals, params }) => {
  const { a, k } = await kampagneLaden(locals, params);
  return {
    kampagne: kopf(k),
    gruppen: await mitInhaltsKontext(a, (c) => gruppenFuerKampagne(c, k.bereich_id)),
    haeufigkeiten: HAEUFIGKEITEN,
    tageszeiten: TAGESZEIT_TEXT,
    hochformatKeins: k.hochformat === 'keins',
    werte: { gruppen: k.gruppen, haeufigkeit: k.haeufigkeit, tageszeit: k.tageszeit },
  };
};

export const actions: Actions = {
  default: async (event) => {
    const { a, k } = await kampagneLaden(event.locals, event.params);
    const form = await event.request.formData();
    try {
      const v = verteilungSchema.parse({
        gruppen: form.getAll('gruppen').map(String),
        haeufigkeit: String(form.get('haeufigkeit') ?? ''),
        tageszeit: String(form.get('tageszeit') ?? ''),
      });
      await mitInhaltsKontext(a, (c) =>
        verteilungSpeichern(c, k.id, v, handelnd(a), clientIp(event)),
      );
    } catch (err) {
      return alsFormFehler(err);
    }
    redirect(303, `/inhalte/kampagnen/${k.id}/pruefen`);
  },
};
