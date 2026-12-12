import { fail } from '@sveltejs/kit';
import { z } from 'zod';
import { handelnd, mitInhaltsKontext, requireRight } from '#lib/server/guard.ts';
import {
  createAusnahme,
  deleteAusnahme,
  InhaltFehler,
  listAusnahmen,
  listZeitplaene,
} from '#lib/server/inhalte.ts';
import { clientIp } from '#lib/server/request.ts';
import { ausnahmeSchema, issue, ziel } from '#lib/server/zeitplan-formular.ts';
import type { Actions, PageServerLoad } from './$types';

// Exceptions such as closing days (spec 9.1); own page since 0.64.0.
export const load: PageServerLoad = async ({ locals }) => {
  const a = requireRight(locals, 'inhalte');
  const { gruppen, ausnahmen } = await mitInhaltsKontext(a, async (c) => ({
    gruppen: await listZeitplaene(c),
    ausnahmen: await listAusnahmen(c),
  }));
  const bereiche = [
    ...new Map(gruppen.map((g) => [g.bereich_id, { id: g.bereich_id, name: g.bereich }])).values(),
  ];
  return {
    ausnahmen,
    bereiche,
    gruppen: gruppen.map((g) => ({ id: g.id, name: g.name, bereich_id: g.bereich_id })),
    mehrereBereiche: bereiche.length > 1,
  };
};

export const actions: Actions = {
  ausnahme: async (event) => {
    const a = requireRight(event.locals, 'inhalte');
    const raw = Object.fromEntries(await event.request.formData());
    const werte = {
      name: String(raw.name ?? ''),
      ziel: String(raw.ziel ?? ''),
      von: String(raw.von ?? ''),
      bis: String(raw.bis ?? ''),
      wirkung: String(raw.wirkung ?? ''),
    };
    const parsed = ausnahmeSchema.safeParse(raw);
    if (!parsed.success) return fail(400, { form: 'ausnahme', werte, ...issue(parsed.error) });
    const z_ = ziel(parsed.data.ziel);
    if (!z_) {
      return fail(400, {
        form: 'ausnahme',
        werte,
        feld: 'ziel',
        fehler: 'Wähle, für wen die Ausnahme gilt.',
      });
    }
    try {
      await mitInhaltsKontext(a, async (c) => {
        let bereichId = z_.bereichId;
        if (z_.gruppeId) {
          const g = (await listZeitplaene(c)).find((x) => x.id === z_.gruppeId);
          if (!g) throw new InhaltFehler('Diese Gruppe gibt es nicht mehr.');
          bereichId = g.bereich_id;
        }
        await createAusnahme(
          c,
          {
            bereichId,
            gruppeId: z_.gruppeId,
            name: parsed.data.name,
            von: parsed.data.von,
            bis: parsed.data.bis,
            wirkung: parsed.data.wirkung,
          },
          handelnd(a),
          clientIp(event),
        );
      });
    } catch (err) {
      if (err instanceof InhaltFehler) {
        const feld = /Name/.test(err.message)
          ? 'name'
          : /Gruppe|Bereich/.test(err.message)
            ? 'ziel'
            : 'von';
        return fail(400, { form: 'ausnahme', werte, feld, fehler: err.message });
      }
      throw err;
    }
    return { toast: 'Ausnahme angelegt.' };
  },

  ausnahme_loeschen: async (event) => {
    const a = requireRight(event.locals, 'inhalte');
    const id = String((await event.request.formData()).get('ausnahme') ?? '');
    if (!z.uuid().safeParse(id).success)
      return fail(400, { form: 'ausnahmen', fehler: 'Diese Ausnahme gibt es nicht.' });
    try {
      await mitInhaltsKontext(a, (c) => deleteAusnahme(c, id, handelnd(a), clientIp(event)));
    } catch (err) {
      if (err instanceof InhaltFehler) return fail(400, { form: 'ausnahmen', fehler: err.message });
      throw err;
    }
    return { toast: 'Ausnahme gelöscht.' };
  },
};
