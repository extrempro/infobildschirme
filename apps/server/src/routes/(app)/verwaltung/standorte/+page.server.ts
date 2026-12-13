import { fail, redirect } from '@sveltejs/kit';
import { BildschirmFehler, createStandort } from '#lib/server/bildschirme.ts';
import { handelnd, mitKontext, requireRight } from '#lib/server/guard.ts';
import { clientIp } from '#lib/server/request.ts';
import { standorteUebersicht, standortSchema } from '#lib/server/standorte.ts';
import type { Actions, PageServerLoad } from './$types';

// Verwaltung › Standorte (overhaul 0.91.0): overview with the state of the screens; details,
// renaming, moving screens and deleting on the page of each location.
export const load: PageServerLoad = async ({ locals }) => {
  const a = requireRight(locals, 'verwaltung');
  return { standorte: await mitKontext(a, (c) => standorteUebersicht(c)) };
};

export const actions: Actions = {
  anlegen: async (event) => {
    const a = requireRight(event.locals, 'verwaltung');
    const raw = Object.fromEntries(await event.request.formData());
    const werte = { kuerzel: String(raw.kuerzel ?? ''), name: String(raw.name ?? '') };
    const parsed = standortSchema.safeParse(raw);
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
    const neu = await mitKontext(a, (c) =>
      c.query<{ id: string }>('SELECT id FROM standorte WHERE kuerzel = $1', [parsed.data.kuerzel]),
    );
    redirect(303, `/verwaltung/standorte/${neu.rows[0]!.id}?angelegt`);
  },
};
