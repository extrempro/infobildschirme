import { fail } from '@sveltejs/kit';
import { z } from 'zod';
import { darf, nurSchmal } from '#lib/server/auth/rights.ts';
import { handelnd, mitHinweisKontext, requireRight } from '#lib/server/guard.ts';
import {
  AUFBEWAHRUNG_TAGE,
  hinweisBeenden,
  hinweiseLaden,
  hinweisLoeschen,
  hinweisOrte,
  vorlagenLaden,
  type HinweisEintrag,
} from '#lib/server/hinweise.ts';
import { InhaltFehler } from '#lib/server/inhalte.ts';
import { clientIp } from '#lib/server/request.ts';
import type { Actions, PageServerLoad } from './$types';

const fuerSeite = (h: HinweisEintrag) => ({
  id: h.id,
  titel: h.titel,
  text: h.text,
  symbol: h.symbol,
  art: h.art,
  ab: h.ab.toISOString(),
  bis: h.bis.toISOString(),
  orte: h.gruppen.map((g) => g.name),
  bildschirme: h.bildschirme,
});

// Notes (spec 7.4): templates to start quickly, what runs now, what is planned, what has ended.
export const load: PageServerLoad = async ({ locals }) => {
  const a = requireRight(locals, 'hinweise');
  const { liste, vorlagen, orte } = await mitHinweisKontext(a, async (c) => ({
    liste: await hinweiseLaden(c),
    vorlagen: await vorlagenLaden(c),
    orte: await hinweisOrte(c),
  }));
  return {
    laeuft: liste.laeuft.map(fuerSeite),
    geplant: liste.geplant.map(fuerSeite),
    abgelaufen: liste.abgelaufen.map(fuerSeite),
    vorlagen: vorlagen.map((v) => ({ id: v.id, titel: v.titel, symbol: v.symbol })),
    ohneOrte: orte.length === 0,
    aufbewahrung: AUFBEWAHRUNG_TAGE,
    // Templates are kept by the editors (right „Inhalte“).
    darfVorlagen: darf(a.zugriff, 'inhalte'),
    nurSchmal: nurSchmal(a.zugriff) !== null,
  };
};

const id = async (request: Request) => {
  const v = String((await request.formData()).get('id') ?? '');
  return z.uuid().safeParse(v).success ? v : null;
};

export const actions: Actions = {
  beenden: async (event) => {
    const a = requireRight(event.locals, 'hinweise');
    const h = await id(event.request);
    if (!h) return fail(400, { fehler: 'Diesen Hinweis gibt es nicht.' });
    try {
      const titel = await mitHinweisKontext(a, (c) =>
        hinweisBeenden(c, h, handelnd(a), clientIp(event)),
      );
      return { toast: `„${titel}“ beendet.` };
    } catch (err) {
      if (err instanceof InhaltFehler) return fail(400, { fehler: err.message });
      throw err;
    }
  },
  loeschen: async (event) => {
    const a = requireRight(event.locals, 'hinweise');
    const h = await id(event.request);
    if (!h) return fail(400, { fehler: 'Diesen Hinweis gibt es nicht.' });
    try {
      const titel = await mitHinweisKontext(a, (c) =>
        hinweisLoeschen(c, h, handelnd(a), clientIp(event)),
      );
      return { toast: `„${titel}“ gelöscht.` };
    } catch (err) {
      if (err instanceof InhaltFehler) return fail(400, { fehler: err.message });
      throw err;
    }
  },
};
