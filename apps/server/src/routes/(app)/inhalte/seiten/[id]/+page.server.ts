import { error, fail, redirect } from '@sveltejs/kit';
import { z } from 'zod';
import { handelnd, mitInhaltsKontext, requireRight } from '#lib/server/guard.ts';
import { InhaltFehler, listMedien, medienKuerzel } from '#lib/server/inhalte.ts';
import { clientIp } from '#lib/server/request.ts';
import {
  BAUSTEIN_TEXT,
  BAUSTEINE,
  deleteSeite,
  fassungsHinweise,
  getSeite,
  RASTER,
  RASTER_TEXT,
  RASTER_ZONEN,
  seiteSchema,
  seitenKuerzel,
  updateSeite,
  ZONEN_TEXT,
  zonenAusFormular,
} from '#lib/server/seiten.ts';
import { produktionenFuerVorlage, sparten, spielstaetten } from '#lib/server/spielplan/lesen.ts';
import { playerWebPfad } from '#lib/server/vorschau.ts';
import type { Actions, PageServerLoad } from './$types';

// Page editor (from 0.54.0): grid, the contents of each zone, display time; preview of the
// saved state with the real player UI, landscape and portrait.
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
      medien: (await listMedien(c)).filter((m) => m.bereich_id === s.bereich_id),
      produktionen: await produktionenFuerVorlage(c),
      spielstaetten: await spielstaetten(c),
      sparten: await sparten(c),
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
    },
    hinweise: d.hinweise,
    medien: d.medien
      .filter((m) => m.status === 'fertig')
      .map((m) => ({
        id: m.id,
        name: `${m.name} (${medienKuerzel(m.nummer)}, ${m.art === 'video' ? 'Video' : 'Bild'})`,
      })),
    produktionen: d.produktionen.map((p) => ({
      id: p.id,
      name: p.untertitel ? `${p.titel} – ${p.untertitel}` : p.titel,
    })),
    spielstaetten: d.spielstaetten,
    sparten: d.sparten,
    raster: RASTER.map((r) => ({ wert: r, text: RASTER_TEXT[r] })),
    rasterZonen: RASTER_ZONEN,
    zonenText: ZONEN_TEXT,
    bausteine: BAUSTEINE.map((b) => ({ wert: b, text: BAUSTEIN_TEXT[b] })),
    vorschau: playerWebPfad() !== null,
  };
};

export const actions: Actions = {
  speichern: async (event) => {
    const a = requireRight(event.locals, 'inhalte');
    const id = seiteId(event.params);
    const form = await event.request.formData();
    const raster = z.enum(RASTER).safeParse(form.get('raster'));
    const roh = {
      name: String(form.get('name') ?? ''),
      raster: raster.success ? raster.data : 'vollbild',
      dauer_s: String(form.get('dauer_s') ?? ''),
      zonen: zonenAusFormular(raster.success ? raster.data : 'vollbild', form),
    };
    const parsed = seiteSchema.safeParse(roh);
    if (!parsed.success) {
      const issue = parsed.error.issues[0];
      const pfad = issue?.path ?? [];
      return fail(400, {
        werte: roh,
        feld: pfad[0] === 'zonen' ? `zone${String(pfad[1] ?? '')}` : String(pfad[0] ?? ''),
        fehler: issue?.message ?? 'Eingabe prüfen.',
      });
    }
    try {
      await mitInhaltsKontext(a, (c) =>
        updateSeite(c, id, parsed.data, handelnd(a), clientIp(event)),
      );
    } catch (err) {
      if (err instanceof InhaltFehler)
        return fail(400, { werte: roh, feld: '', fehler: err.message });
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
};
