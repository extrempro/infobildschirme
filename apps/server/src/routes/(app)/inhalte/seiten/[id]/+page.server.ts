import { error, fail, redirect } from '@sveltejs/kit';
import { z } from 'zod';
import { handelnd, mitInhaltsKontext, requireRight } from '#lib/server/guard.ts';
import { InhaltFehler } from '#lib/server/inhalte.ts';
import { clientIp } from '#lib/server/request.ts';
import { editorDaten } from '#lib/server/seiten-editor.ts';
import {
  deleteSeite,
  fassungsHinweise,
  getSeite,
  seiteLesen,
  seitenKuerzel,
  updateSeite,
} from '#lib/server/seiten.ts';
import { umzugAktion, umzugDaten } from '#lib/server/umzug-seite.ts';
import type { Actions, PageServerLoad } from './$types';

// Page editor (from 0.54.0, one step with live preview from 0.55.0): grid, the contents of
// each zone, display time; the preview follows the draft (SeiteEditor).
function seiteId(params: { id: string }): string {
  if (!z.uuid().safeParse(params.id).success) error(404, 'Diese Seite gibt es nicht.');
  return params.id;
}

export const load: PageServerLoad = async ({ locals, params }) => {
  const a = requireRight(locals, 'inhalte');
  const id = seiteId(params);
  const d = await mitInhaltsKontext(a, async (c) => {
    const s = await getSeite(c, id);
    if (!s) return null;
    return {
      s,
      hinweise: await fassungsHinweise(c, s),
      daten: await editorDaten(c, [s.bereich_id]),
    };
  });
  if (!d) error(404, 'Diese Seite gibt es nicht.');
  return {
    seite: {
      id: d.s.id,
      kuerzel: seitenKuerzel(d.s.nummer),
      name: d.s.name,
      raster: d.s.raster,
      zonen: d.s.zonen,
      dauer_s: Math.round(d.s.dauer_ms / 1000),
      playlists: d.s.playlists,
      bereich: d.s.bereich,
      bereich_id: d.s.bereich_id,
    },
    hinweise: d.hinweise,
    daten: d.daten,
    umzug: await umzugDaten(a, 'seite', d.s.id, d.s.bereich_id),
  };
};

export const actions: Actions = {
  speichern: async (event) => {
    const a = requireRight(event.locals, 'inhalte');
    const id = seiteId(event.params);
    const g = seiteLesen(await event.request.formData());
    if (!g.ok) return fail(400, { werte: g.roh, feld: g.feld, fehler: g.fehler });
    try {
      await mitInhaltsKontext(a, (c) => updateSeite(c, id, g.daten, handelnd(a), clientIp(event)));
    } catch (err) {
      if (err instanceof InhaltFehler)
        return fail(400, { werte: g.roh, feld: '', fehler: err.message });
      throw err;
    }
    return { toast: 'Seite gespeichert.' };
  },
  loeschen: async (event) => {
    const a = requireRight(event.locals, 'inhalte');
    const id = seiteId(event.params);
    try {
      await mitInhaltsKontext(a, (c) => deleteSeite(c, id, handelnd(a), clientIp(event)));
    } catch (err) {
      if (err instanceof InhaltFehler) return fail(400, { feld: '', fehler: err.message });
      throw err;
    }
    redirect(303, '/inhalte/seiten?geloescht=1');
  },
  // In anderen Bereich (from 0.75.0, IT only)
  bereichKopieren: (event) => umzugAktion(event, 'seite', seiteId(event.params), 'kopieren'),
  bereichVerschieben: (event) => umzugAktion(event, 'seite', seiteId(event.params), 'verschieben'),
};
