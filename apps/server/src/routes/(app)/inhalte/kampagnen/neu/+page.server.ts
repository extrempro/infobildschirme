import { fail, redirect } from '@sveltejs/kit';
import { inhaltsBereiche } from '#lib/server/auth/rights.ts';
import { handelnd, mitInhaltsKontext, requireRight } from '#lib/server/guard.ts';
import { alsFormFehler } from '#lib/server/kampagnen-seite.ts';
import {
  KAMPAGNEN_BEREICH,
  grunddatenSchema,
  kampagneAnlegen,
  produktionenFuerKampagne,
} from '#lib/server/kampagnen.ts';
import { ortsTag } from '@infobildschirme/manifest';
import { clientIp } from '#lib/server/request.ts';
import type { Actions, PageServerLoad } from './$types';

// Campaign assistant, step 1 for a new campaign (spec 7.5).
export const load: PageServerLoad = async ({ locals, url }) => {
  const a = requireRight(locals, 'inhalte');
  const ids = inhaltsBereiche(a.zugriff);
  const produktionen = await mitInhaltsKontext(a, produktionenFuerKampagne);
  const p = url.searchParams.get('produktion') ?? '';
  return {
    produktionen,
    bereiche: a.zugriff.bereiche
      .filter((b) => ids.includes(b.id) && b.kuerzel === KAMPAGNEN_BEREICH)
      .map((b) => ({ id: b.id, name: b.name })),
    werte: {
      produktion: produktionen.some((x) => x.id === p) ? p : '',
      start: ortsTag(new Date()),
      ende: '',
    },
  };
};

export const actions: Actions = {
  default: async (event) => {
    const a = requireRight(event.locals, 'inhalte');
    const form = await event.request.formData();
    const bereich = String(form.get('bereich') ?? '');
    if (!inhaltsBereiche(a.zugriff).includes(bereich)) {
      return fail(403, { feld: 'bereich', fehler: 'In diesem Bereich darfst du nichts anlegen.' });
    }
    let id: string;
    try {
      const g = grunddatenSchema.parse({
        produktion: String(form.get('produktion') ?? ''),
        start: String(form.get('start') ?? ''),
        ende: String(form.get('ende') ?? ''),
      });
      ({ id } = await mitInhaltsKontext(a, (c) =>
        kampagneAnlegen(c, bereich, g, handelnd(a), clientIp(event)),
      ));
    } catch (err) {
      return alsFormFehler(err);
    }
    redirect(303, `/inhalte/kampagnen/${id}/material`);
  },
};
