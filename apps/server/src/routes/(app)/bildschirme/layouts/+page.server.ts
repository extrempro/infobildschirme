import { fail } from '@sveltejs/kit';
import { z } from 'zod';
import { handelnd, mitKontext, requireRight } from '#lib/server/guard.ts';
import {
  FUSS_TEILE,
  FUSS_TEXT,
  LAYOUT_TEXT,
  layoutAus,
  LayoutFehler,
  layoutSetzen,
  listLayoutGruppen,
  SEITE_TEXT,
} from '#lib/server/layouts.ts';
import { clientIp } from '#lib/server/request.ts';
import { playerWebPfad } from '#lib/server/vorschau.ts';
import { LAYOUTS, SEITE_INHALTE } from '@infobildschirme/manifest';
import type { Actions, PageServerLoad } from './$types';

// Layouts & zones per group (spec 7.3): only the IT.
export const load: PageServerLoad = async ({ locals, url }) => {
  const a = requireRight(locals, 'verwaltung');
  const gruppen = await mitKontext(a, (c) => listLayoutGruppen(c));
  const g = url.searchParams.get('gruppe');
  const gewaehlt = gruppen.find((x) => x.id === g) ?? gruppen[0] ?? null;
  return {
    gruppen,
    gewaehlt,
    layouts: LAYOUTS.map((id) => ({ id, ...LAYOUT_TEXT[id] })),
    seiten: SEITE_INHALTE.map((id) => ({ id, text: SEITE_TEXT[id] })),
    fuesse: FUSS_TEILE.map((id) => ({ id, text: FUSS_TEXT[id] })),
    vorschau: playerWebPfad() !== null,
  };
};

export const actions: Actions = {
  speichern: async (event) => {
    const a = requireRight(event.locals, 'verwaltung');
    const f = await event.request.formData();
    const gruppe = z.uuid().safeParse(f.get('gruppe'));
    if (!gruppe.success) return fail(400, { fehler: 'Wähle eine Gruppe.' });
    let name: string;
    try {
      const werte = layoutAus(f);
      name = await mitKontext(a, (c) =>
        layoutSetzen(c, gruppe.data, werte, handelnd(a), clientIp(event)),
      );
    } catch (err) {
      if (err instanceof LayoutFehler) return fail(400, { fehler: err.message });
      throw err;
    }
    return {
      toast: `Layout für „${name}“ gespeichert. Die Bildschirme übernehmen es mit dem nächsten Abgleich.`,
      stand: Date.now(),
    };
  },
};
