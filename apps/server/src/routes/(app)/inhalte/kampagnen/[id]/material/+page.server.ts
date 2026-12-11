import { redirect } from '@sveltejs/kit';
import { handelnd, mitInhaltsKontext } from '#lib/server/guard.ts';
import { alsFormFehler, kampagneLaden, kopf } from '#lib/server/kampagnen-seite.ts';
import {
  HOCHFORMAT_TEXT,
  materialSchema,
  materialSpeichern,
  medienFuerKampagne,
} from '#lib/server/kampagnen.ts';
import { limitFromEnv } from '#lib/server/ratelimit.ts';
import { clientIp } from '#lib/server/request.ts';
import type { Actions, PageServerLoad } from './$types';

// Step 2 (spec 7.5): landscape (required), portrait on one of four ways, rights.
export const load: PageServerLoad = async ({ locals, params }) => {
  const { a, k } = await kampagneLaden(locals, params);
  const d = await mitInhaltsKontext(a, async (c) => ({
    medien: await medienFuerKampagne(c, k.bereich_id),
    nachweis:
      (
        await c.query<{ bildnachweis: string | null }>(
          'SELECT bildnachweis FROM spielplan_produktionen WHERE id = $1',
          [k.produktion_id],
        )
      ).rows[0]?.bildnachweis ?? null,
  }));
  return {
    kampagne: kopf(k),
    bereich: k.bereich_id,
    medien: d.medien,
    nachweis: d.nachweis,
    wege: HOCHFORMAT_TEXT,
    werte: {
      quer: k.quer_medium_id ?? '',
      hochformat: k.hochformat,
      hoch: k.hoch_medium_id ?? '',
      rechte: k.rechte_bis ?? '',
    },
    grenzen: {
      bildMb: limitFromEnv('MEDIEN_MAX_BILD_MB', 50),
      videoMb: limitFromEnv('MEDIEN_MAX_VIDEO_MB', 2048),
    },
  };
};

export const actions: Actions = {
  default: async (event) => {
    const { a, k } = await kampagneLaden(event.locals, event.params);
    const form = await event.request.formData();
    try {
      const m = materialSchema.parse({
        quer: String(form.get('quer') ?? ''),
        hochformat: String(form.get('hochformat') ?? ''),
        hoch: String(form.get('hoch') ?? ''),
        rechte: String(form.get('rechte') ?? ''),
      });
      await mitInhaltsKontext(a, (c) =>
        materialSpeichern(c, k.id, m, handelnd(a), clientIp(event)),
      );
    } catch (err) {
      return alsFormFehler(err);
    }
    redirect(303, `/inhalte/kampagnen/${k.id}/einblendung`);
  },
};
