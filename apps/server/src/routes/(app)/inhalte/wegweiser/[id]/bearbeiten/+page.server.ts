import { error, fail, redirect } from '@sveltejs/kit';
import { z } from 'zod';
import { handelnd, mitInhaltsKontext, requireRight } from '#lib/server/guard.ts';
import { InhaltFehler } from '#lib/server/inhalte.ts';
import { clientIp } from '#lib/server/request.ts';
import {
  aufbauAusFormular,
  aufbauSchema,
  getWegweiser,
  SEITEN,
  updateAufbau,
  wegweiserKuerzel,
} from '#lib/server/wegweiser.ts';
import type { Actions, PageServerLoad } from './$types';

// Structure of a wayfinding view: name, head line, levels with symbols per side.
function wegweiserId(params: { id: string }): string {
  if (!z.uuid().safeParse(params.id).success) error(404, 'Diesen Wegweiser gibt es nicht.');
  return params.id;
}

export const load: PageServerLoad = async ({ locals, params }) => {
  const a = requireRight(locals, 'inhalte');
  const w = await mitInhaltsKontext(a, (c) => getWegweiser(c, wegweiserId(params)));
  if (!w) error(404, 'Diesen Wegweiser gibt es nicht.');
  return {
    wegweiser: {
      id: w.id,
      kuerzel: wegweiserKuerzel(w.nummer),
      name: w.name,
      kopf_links: w.kopf_links ?? '',
      kopf_rechts: w.kopf_rechts ?? '',
      ebenen: w.ebenen.map((e) => ({
        id: e.id as string | null,
        titel: e.titel,
        titel_en: e.titel_en ?? '',
        symbole: Object.fromEntries(
          SEITEN.map((s) => [
            s,
            e.symbole.filter((x) => x.seite === s).map((x) => x.art as string),
          ]),
        ) as Record<(typeof SEITEN)[number], string[]>,
      })),
    },
  };
};

export const actions: Actions = {
  default: async (event) => {
    const a = requireRight(event.locals, 'inhalte');
    const id = wegweiserId(event.params);
    const roh = aufbauAusFormular(await event.request.formData());
    const g = aufbauSchema.safeParse(roh);
    if (!g.success) {
      const i = g.error.issues[0]!;
      const feld =
        i.path.length >= 3 && i.path[0] === 'ebenen'
          ? `e${String(i.path[1])}_${String(i.path[2])}`
          : String(i.path[0] ?? '');
      return fail(400, { werte: roh, feld, fehler: i.message });
    }
    try {
      await mitInhaltsKontext(a, (c) => updateAufbau(c, id, g.data, handelnd(a), clientIp(event)));
    } catch (err) {
      if (err instanceof InhaltFehler) {
        return fail(400, {
          werte: roh,
          feld: /Name/.test(err.message) ? 'name' : '',
          fehler: err.message,
        });
      }
      throw err;
    }
    redirect(303, `/inhalte/wegweiser/${id}?gespeichert=1`);
  },
};
