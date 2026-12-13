import { nurSchmal } from '#lib/server/auth/rights.ts';
import { heuteOrt, hinweisPlaylists, hinweisLoeschen, SYMBOL_NAME } from '#lib/server/hinweise.ts';
import { handelnd, mitHinweisKontext, requireRight } from '#lib/server/guard.ts';
import { InhaltFehler } from '#lib/server/inhalte.ts';
import { clientIp } from '#lib/server/request.ts';
import { fail } from '@sveltejs/kit';
import { z } from 'zod';
import type { Actions, PageServerLoad } from './$types';

// Notes (from 0.76.0): released playlists with their notes; editors and „Hinweise schreiben“.
export const load: PageServerLoad = async ({ locals }) => {
  const a = requireRight(locals, 'hinweise');
  const playlists = await mitHinweisKontext(a, (c) => hinweisPlaylists(c));
  return {
    playlists,
    heute: heuteOrt(),
    symbole: SYMBOL_NAME,
    nurSchmal: nurSchmal(a.zugriff) !== null,
  };
};

export const actions: Actions = {
  loeschen: async (event) => {
    const a = requireRight(event.locals, 'hinweise');
    const id = String((await event.request.formData()).get('id') ?? '');
    if (!z.uuid().safeParse(id).success)
      return fail(400, { fehler: 'Diesen Hinweis gibt es nicht.' });
    try {
      await mitHinweisKontext(a, (c) => hinweisLoeschen(c, id, handelnd(a), clientIp(event)));
    } catch (err) {
      if (err instanceof InhaltFehler) return fail(400, { fehler: err.message });
      throw err;
    }
    return { toast: 'Hinweis gelöscht.' };
  },
};
