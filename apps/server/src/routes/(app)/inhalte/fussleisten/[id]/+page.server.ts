import { error, fail, redirect } from '@sveltejs/kit';
import { z } from 'zod';
import { handelnd, mitInhaltsKontext, requireRight } from '#lib/server/guard.ts';
import {
  copyFussleiste,
  deleteFussleiste,
  formateVon,
  FUSS_INHALT_AUSWAHL,
  FUSS_SYMBOL_AUSWAHL,
  fussleisteAusFormular,
  fussleisteWerte,
  getFussleiste,
  updateFussleiste,
} from '#lib/server/fussleisten.ts';
import { heuteBerlin, InhaltFehler, playlistKuerzel } from '#lib/server/inhalte.ts';
import { clientIp } from '#lib/server/request.ts';
import type { Actions, PageServerLoad } from './$types';

// One foot strip (from 0.88.0): places, where it runs, copy and delete.
export const load: PageServerLoad = async ({ locals, params }) => {
  const a = requireRight(locals, 'inhalte');
  if (!z.uuid().safeParse(params.id).success) error(404, 'Nicht gefunden.');
  const f = await mitInhaltsKontext(a, async (c) => {
    const leiste = await getFussleiste(c, params.id);
    if (!leiste) return null;
    const nummern = await c.query<{ id: string; nummer: number }>(
      'SELECT id, nummer FROM playlists WHERE id = ANY ($1::uuid[])',
      [leiste.playlists.map((p) => p.id)],
    );
    const nr = new Map(nummern.rows.map((r) => [r.id, r.nummer]));
    return {
      ...leiste,
      playlists: leiste.playlists.map((p) => ({
        ...p,
        kuerzel: playlistKuerzel(nr.get(p.id) ?? 0),
      })),
    };
  });
  if (!f) error(404, 'Diese Fußleiste gibt es nicht.');
  return {
    leiste: { id: f.id, kuerzel: f.kuerzel, name: f.name, bereich: f.bereich },
    werte: fussleisteWerte(f, f.bereich_id),
    playlists: f.playlists,
    inhalte: FUSS_INHALT_AUSWAHL,
    symbole: FUSS_SYMBOL_AUSWAHL,
    formate: formateVon(f.playlists),
    heute: heuteBerlin(),
  };
};

export const actions: Actions = {
  speichern: async (event) => {
    const a = requireRight(event.locals, 'inhalte');
    const form = await event.request.formData();
    // the formats the strip runs in decide which lengths count
    const leiste = await mitInhaltsKontext(a, (c) => getFussleiste(c, event.params.id));
    if (!leiste) error(404, 'Diese Fußleiste gibt es nicht.');
    const r = fussleisteAusFormular(form, {
      formate: formateVon(leiste.playlists),
      heute: heuteBerlin(),
    });
    if (!r.ok) return fail(400, { feld: r.feld, fehler: r.fehler, werte: r.werte });
    try {
      await mitInhaltsKontext(a, (c) =>
        updateFussleiste(c, event.params.id, r, handelnd(a), clientIp(event)),
      );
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
    return {
      toast: 'Fußleiste gespeichert. Die Bildschirme übernehmen sie beim nächsten Abgleich.',
    };
  },
  kopieren: async (event) => {
    const a = requireRight(event.locals, 'inhalte');
    let id: string;
    try {
      ({ id } = await mitInhaltsKontext(a, (c) =>
        copyFussleiste(c, event.params.id, handelnd(a), clientIp(event)),
      ));
    } catch (err) {
      if (err instanceof InhaltFehler) return fail(400, { fehler: err.message });
      throw err;
    }
    redirect(303, `/inhalte/fussleisten/${id}?kopiert`);
  },
  loeschen: async (event) => {
    const a = requireRight(event.locals, 'inhalte');
    try {
      await mitInhaltsKontext(a, (c) =>
        deleteFussleiste(c, event.params.id, handelnd(a), clientIp(event)),
      );
    } catch (err) {
      if (err instanceof InhaltFehler) return fail(400, { fehler: err.message });
      throw err;
    }
    redirect(303, '/inhalte/fussleisten?geloescht');
  },
};
