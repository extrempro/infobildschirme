import { HINWEIS_TEXT_MAX, HINWEIS_TITEL_MAX } from '@infobildschirme/manifest';
import { error, fail, redirect } from '@sveltejs/kit';
import { z } from 'zod';
import { nurSchmal } from '#lib/server/auth/rights.ts';
import { handelnd, mitHinweisKontext, requireRight } from '#lib/server/guard.ts';
import { wann } from '#lib/hinweis-text.ts';
import {
  endeTexte,
  hinweisAendern,
  hinweisBeenden,
  hinweisLaden,
  hinweisOrte,
  hinweisPruefen,
  ortsDatum,
  SYMBOL_NAME,
  werteVon,
} from '#lib/server/hinweise.ts';
import { InhaltFehler } from '#lib/server/inhalte.ts';
import { clientIp } from '#lib/server/request.ts';
import type { Actions, PageServerLoad } from './$types';

function hinweisId(params: { id: string }): string {
  if (!z.uuid().safeParse(params.id).success) error(404, 'Diesen Hinweis gibt es nicht.');
  return params.id;
}

// Change a running or planned note; an ended one is shown again as a new note.
export const load: PageServerLoad = async ({ locals, params }) => {
  const a = requireRight(locals, 'hinweise');
  const id = hinweisId(params);
  const jetzt = new Date();
  const { h, bereiche } = await mitHinweisKontext(a, async (c) => ({
    h: await hinweisLaden(c, id, jetzt),
    bereiche: await hinweisOrte(c),
  }));
  if (!h) error(404, 'Diesen Hinweis gibt es nicht mehr.');
  if (h.status === 'abgelaufen') redirect(303, `/inhalte/hinweise/neu?von=${h.id}`);
  return {
    hinweis: { id: h.id, titel: h.titel, laeuft: h.status === 'laeuft' },
    laeuftSeit: h.status === 'laeuft' ? wann(h.ab, jetzt) : null,
    bereiche: bereiche.filter((b) => b.id === h.bereich_id),
    werte: werteVon(h, jetzt),
    endeTexte: endeTexte(jetzt),
    heute: ortsDatum(jetzt).datum,
    symbole: SYMBOL_NAME,
    titelMax: HINWEIS_TITEL_MAX,
    textMax: HINWEIS_TEXT_MAX,
    nurSchmal: nurSchmal(a.zugriff) !== null,
  };
};

export const actions: Actions = {
  speichern: async (event) => {
    const a = requireRight(event.locals, 'hinweise');
    const id = hinweisId(event.params);
    const jetzt = new Date();
    const fd = await event.request.formData();
    try {
      const fehler = await mitHinweisKontext(a, async (c) => {
        const alt = await hinweisLaden(c, id, jetzt);
        if (!alt) throw new InhaltFehler('Diesen Hinweis gibt es nicht mehr.');
        const r = hinweisPruefen(fd, jetzt, alt.status === 'laeuft' ? alt.ab : null);
        if (!r.ok) return r;
        await hinweisAendern(c, id, r.hinweis, handelnd(a), clientIp(event));
        return null;
      });
      if (fehler) return fail(400, { feld: fehler.feld, fehler: fehler.fehler });
    } catch (err) {
      if (err instanceof InhaltFehler) return fail(400, { feld: null, fehler: err.message });
      throw err;
    }
    redirect(303, '/inhalte/hinweise?gespeichert=geaendert');
  },
  beenden: async (event) => {
    const a = requireRight(event.locals, 'hinweise');
    const id = hinweisId(event.params);
    try {
      await mitHinweisKontext(a, (c) => hinweisBeenden(c, id, handelnd(a), clientIp(event)));
    } catch (err) {
      if (err instanceof InhaltFehler) return fail(400, { feld: null, fehler: err.message });
      throw err;
    }
    redirect(303, '/inhalte/hinweise?gespeichert=beendet');
  },
};
