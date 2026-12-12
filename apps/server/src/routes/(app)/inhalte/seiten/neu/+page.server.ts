import { error, fail, redirect } from '@sveltejs/kit';
import { bereicheMit, inhaltsBereiche } from '#lib/server/auth/rights.ts';
import { handelnd, mitInhaltsKontext, requireRight } from '#lib/server/guard.ts';
import { InhaltFehler } from '#lib/server/inhalte.ts';
import { clientIp } from '#lib/server/request.ts';
import { editorDaten } from '#lib/server/seiten-editor.ts';
import { createSeite, leereZone, SEITE_DAUER_MS, seiteLesen } from '#lib/server/seiten.ts';
import type { Actions, PageServerLoad } from './$types';

// New page (one step from 0.55.0): the same editor as for a saved page; nothing is stored
// until „Seite anlegen“. Start: full screen with an empty text zone.
export const load: PageServerLoad = async ({ locals }) => {
  const a = requireRight(locals, 'inhalte');
  const ids = bereicheMit(a.zugriff, 'seiten');
  const bereiche = a.zugriff.bereiche
    .filter((b) => ids.includes(b.id))
    .map((b) => ({ id: b.id, name: b.name }));
  if (bereiche.length === 0) error(403, 'In keinem Bereich darfst du Seiten anlegen.');
  return {
    bereiche,
    start: {
      name: '',
      raster: 'vollbild',
      dauer_s: String(SEITE_DAUER_MS / 1000),
      zonen: [leereZone('haupt')] as unknown as Record<string, unknown>[],
    },
    daten: await mitInhaltsKontext(a, (c) => editorDaten(c, ids)),
  };
};

export const actions: Actions = {
  anlegen: async (event) => {
    const a = requireRight(event.locals, 'inhalte');
    const form = await event.request.formData();
    const g = seiteLesen(form);
    if (!g.ok) return fail(400, { werte: g.roh, feld: g.feld, fehler: g.fehler });
    const bereich = String(form.get('bereich') ?? '');
    if (!inhaltsBereiche(a.zugriff).includes(bereich)) {
      return fail(403, {
        werte: g.roh,
        feld: '',
        fehler: 'In diesem Bereich darfst du nichts anlegen.',
      });
    }
    let id: string;
    try {
      ({ id } = await mitInhaltsKontext(a, (c) =>
        createSeite(c, bereich, g.daten, handelnd(a), clientIp(event)),
      ));
    } catch (err) {
      if (err instanceof InhaltFehler) {
        const name = /Name/.test(err.message);
        return fail(400, { werte: g.roh, feld: name ? 'name' : '', fehler: err.message });
      }
      throw err;
    }
    redirect(303, `/inhalte/seiten/${id}?neu=1`);
  },
};
