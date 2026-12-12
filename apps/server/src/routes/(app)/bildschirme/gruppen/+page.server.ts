import { fail, redirect } from '@sveltejs/kit';
import { z } from 'zod';
import { BildschirmFehler, createGruppe, GRUPPE_NAME_MAX } from '#lib/server/bildschirme.ts';
import { gruppenKarten, minuteHeute } from '#lib/server/gruppen-seite.ts';
import { handelnd, mitKontext, requireRight } from '#lib/server/guard.ts';
import { clientIp } from '#lib/server/request.ts';
import { fenster } from '#lib/server/zeitplan-ansicht.ts';
import type { Actions, PageServerLoad } from './$types';

// Groups (from 0.73.0): place plus schedule. One card per group with what plays now and the
// shutdown time; which dates a slide shows is set at the slide.
export const load: PageServerLoad = async ({ locals }) => {
  const a = requireRight(locals, 'verwaltung');
  const { heute } = fenster();
  const minute = minuteHeute(heute);
  const gruppen = await mitKontext(a, (c) => gruppenKarten(c, heute, minute));
  return {
    gruppen,
    minute,
    bereiche: a.zugriff.bereiche.map((b) => ({ id: b.id, name: b.name })),
  };
};

const schema = z.object({
  name: z
    .string()
    .trim()
    .min(1, 'Gib einen Namen ein.')
    .max(GRUPPE_NAME_MAX, 'Der Name ist zu lang.'),
  bereich: z.uuid('Wähle einen Bereich.'),
});

export const actions: Actions = {
  anlegen: async (event) => {
    const a = requireRight(event.locals, 'verwaltung');
    const raw = Object.fromEntries(await event.request.formData());
    const parsed = schema.safeParse(raw);
    const werte = { name: String(raw.name ?? '') };
    if (!parsed.success) {
      const issue = parsed.error.issues[0];
      return fail(400, {
        werte,
        feld: String(issue?.path[0] ?? ''),
        fehler: issue?.message ?? 'Eingabe prüfen.',
      });
    }
    let id: string;
    try {
      id = await mitKontext(a, (c) =>
        createGruppe(
          c,
          { name: parsed.data.name, bereichId: parsed.data.bereich },
          handelnd(a),
          clientIp(event),
        ),
      );
    } catch (err) {
      if (err instanceof BildschirmFehler)
        return fail(400, { werte, feld: 'name', fehler: err.message });
      throw err;
    }
    redirect(303, `/bildschirme/gruppen/${id}?angelegt`);
  },
};
