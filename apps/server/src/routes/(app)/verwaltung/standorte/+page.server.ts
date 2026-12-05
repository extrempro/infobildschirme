import { fail } from '@sveltejs/kit';
import { z } from 'zod';
import {
  BildschirmFehler,
  createStandort,
  deleteStandort,
  listStandorteMitAnzahl,
} from '#lib/server/bildschirme.ts';
import { handelnd, mitKontext, requireRight } from '#lib/server/guard.ts';
import { clientIp } from '#lib/server/request.ts';
import type { Actions, PageServerLoad } from './$types';

export const load: PageServerLoad = async ({ locals }) => {
  const a = requireRight(locals, 'verwaltung');
  return { standorte: await mitKontext(a, listStandorteMitAnzahl) };
};

const schema = z.object({
  kuerzel: z
    .string()
    .trim()
    .toLowerCase()
    .regex(
      /^[a-z0-9][a-z0-9-]{0,31}$/,
      'Kürzel: Kleinbuchstaben, Ziffern und Bindestrich, höchstens 32 Zeichen.',
    ),
  name: z.string().trim().min(1, 'Gib einen Namen ein.').max(80, 'Der Name ist zu lang.'),
});

export const actions: Actions = {
  anlegen: async (event) => {
    const a = requireRight(event.locals, 'verwaltung');
    const raw = Object.fromEntries(await event.request.formData());
    const parsed = schema.safeParse(raw);
    const werte = { kuerzel: String(raw.kuerzel ?? ''), name: String(raw.name ?? '') };
    if (!parsed.success) {
      const issue = parsed.error.issues[0];
      return fail(400, {
        werte,
        feld: String(issue?.path[0] ?? ''),
        fehler: issue?.message ?? 'Eingabe prüfen.',
      });
    }
    try {
      await mitKontext(a, (c) => createStandort(c, parsed.data, handelnd(a), clientIp(event)));
    } catch (err) {
      if (err instanceof BildschirmFehler)
        return fail(400, { werte, feld: 'kuerzel', fehler: err.message });
      throw err;
    }
    return { toast: 'Standort angelegt.' };
  },

  loeschen: async (event) => {
    const a = requireRight(event.locals, 'verwaltung');
    const id = String((await event.request.formData()).get('standort') ?? '');
    if (!z.uuid().safeParse(id).success)
      return fail(400, { fehler: 'Diesen Standort gibt es nicht.' });
    try {
      await mitKontext(a, (c) => deleteStandort(c, id, handelnd(a), clientIp(event)));
    } catch (err) {
      if (err instanceof BildschirmFehler) return fail(400, { fehler: err.message });
      throw err;
    }
    return { toast: 'Standort gelöscht.' };
  },
};
