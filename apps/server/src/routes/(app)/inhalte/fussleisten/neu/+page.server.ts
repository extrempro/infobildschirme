import { fail, redirect } from '@sveltejs/kit';
import { inhaltsBereiche } from '#lib/server/auth/rights.ts';
import { handelnd, mitInhaltsKontext, requireRight } from '#lib/server/guard.ts';
import {
  createFussleiste,
  FUSS_INHALT_AUSWAHL,
  FUSS_SYMBOL_AUSWAHL,
  FUSS_VORGABE,
  fussleisteAusFormular,
  fussleisteWerte,
} from '#lib/server/fussleisten.ts';
import { heuteBerlin, InhaltFehler } from '#lib/server/inhalte.ts';
import { clientIp } from '#lib/server/request.ts';
import type { Actions, PageServerLoad } from './$types';

// New foot strip (from 0.88.0).
export const load: PageServerLoad = ({ locals }) => {
  const a = requireRight(locals, 'inhalte');
  const ids = inhaltsBereiche(a.zugriff);
  const bereiche = a.zugriff.bereiche
    .filter((b) => ids.includes(b.id))
    .map((b) => ({ id: b.id, name: b.name }));
  return {
    bereiche,
    inhalte: FUSS_INHALT_AUSWAHL,
    symbole: FUSS_SYMBOL_AUSWAHL,
    formate: ['quer'] as ('quer' | 'hoch')[],
    heute: heuteBerlin(),
    werte: fussleisteWerte({ name: '', ...FUSS_VORGABE }, bereiche[0]?.id ?? ''),
  };
};

export const actions: Actions = {
  default: async (event) => {
    const a = requireRight(event.locals, 'inhalte');
    const r = fussleisteAusFormular(await event.request.formData(), {
      formate: ['quer'],
      heute: heuteBerlin(),
    });
    if (!r.ok) return fail(400, { feld: r.feld, fehler: r.fehler, werte: r.werte });
    if (!inhaltsBereiche(a.zugriff).includes(r.bereich)) {
      return fail(403, {
        feld: 'bereich',
        fehler: 'In diesem Bereich darfst du keine Inhalte anlegen.',
        werte: fussleisteWerte(r, r.bereich),
      });
    }
    let id: string;
    try {
      ({ id } = await mitInhaltsKontext(a, (c) =>
        createFussleiste(c, r.bereich, r, handelnd(a), clientIp(event)),
      ));
    } catch (err) {
      if (err instanceof InhaltFehler) {
        return fail(400, {
          feld: 'name',
          fehler: err.message,
          werte: fussleisteWerte(r, r.bereich),
        });
      }
      throw err;
    }
    redirect(303, `/inhalte/fussleisten/${id}?angelegt`);
  },
};
