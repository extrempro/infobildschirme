import { fail } from '@sveltejs/kit';
import { z } from 'zod';
import { handelnd, mitKontext, requireRight } from '#lib/server/guard.ts';
import {
  listTexte,
  MAX_TEXT,
  NotfallFehler,
  textAnlegen,
  textLoeschen,
} from '#lib/server/notfall.ts';
import { clientIp } from '#lib/server/request.ts';
import type { Actions, PageServerLoad } from './$types';

// Verwaltung › Notfall-Texte (spec 10): templates for emergencies, maintained by the IT.
export const load: PageServerLoad = async ({ locals }) => {
  const a = requireRight(locals, 'verwaltung');
  // Areas without the function „Notfall“ (0.111.0): a lasting hint, nobody should be surprised.
  const ohneNotfall = a.zugriff.bereiche
    .filter((b) => !b.funktionen.includes('notfall'))
    .map((b) => ({ id: b.id, name: b.name }));
  return { texte: await mitKontext(a, (c) => listTexte(c)), maxText: MAX_TEXT, ohneNotfall };
};

export const actions: Actions = {
  anlegen: async (event) => {
    const a = requireRight(event.locals, 'verwaltung');
    const f = await event.request.formData();
    const titel = String(f.get('titel') ?? '');
    const text = String(f.get('text') ?? '');
    try {
      await mitKontext(a, (c) => textAnlegen(c, titel, text, handelnd(a), clientIp(event)));
    } catch (err) {
      if (err instanceof NotfallFehler) return fail(400, { fehler: err.message, titel, text });
      throw err;
    }
    return { toast: 'Text angelegt.' };
  },
  loeschen: async (event) => {
    const a = requireRight(event.locals, 'verwaltung');
    const id = z.uuid().safeParse((await event.request.formData()).get('id'));
    if (!id.success) return fail(400, { fehler: 'Unbekannter Text.' });
    try {
      await mitKontext(a, (c) => textLoeschen(c, id.data, handelnd(a), clientIp(event)));
    } catch (err) {
      if (err instanceof NotfallFehler) return fail(400, { fehler: err.message });
      throw err;
    }
    return { toast: 'Text gelöscht.' };
  },
};
