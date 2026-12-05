import { fail } from '@sveltejs/kit';
import { z } from 'zod';
import {
  BildschirmFehler,
  createGruppe,
  deleteGruppe,
  listGruppenMitAnzahl,
} from '#lib/server/bildschirme.ts';
import { handelnd, mitKontext, requireRight } from '#lib/server/guard.ts';
import { clientIp } from '#lib/server/request.ts';
import type { Actions, PageServerLoad } from './$types';

export const load: PageServerLoad = async ({ locals }) => {
  const a = requireRight(locals, 'verwaltung');
  const gruppen = await mitKontext(a, listGruppenMitAnzahl);
  return {
    gruppen: gruppen.map((g) => ({
      id: g.id,
      name: g.name,
      bereich: a.zugriff.bereiche.find((b) => b.id === g.bereich_id)?.name ?? '',
      bildschirme: g.bildschirme,
    })),
    bereiche: a.zugriff.bereiche.map((b) => ({ id: b.id, name: b.name })),
  };
};

const schema = z.object({
  name: z.string().trim().min(1, 'Gib einen Namen ein.').max(80, 'Der Name ist zu lang.'),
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
    try {
      await mitKontext(a, (c) =>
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
    return { toast: 'Gruppe angelegt.' };
  },

  loeschen: async (event) => {
    const a = requireRight(event.locals, 'verwaltung');
    const id = String((await event.request.formData()).get('gruppe') ?? '');
    if (!z.uuid().safeParse(id).success)
      return fail(400, { fehler: 'Diese Gruppe gibt es nicht.' });
    try {
      await mitKontext(a, (c) => deleteGruppe(c, id, handelnd(a), clientIp(event)));
    } catch (err) {
      if (err instanceof BildschirmFehler) return fail(400, { fehler: err.message });
      throw err;
    }
    return { toast: 'Gruppe gelöscht.' };
  },
};
