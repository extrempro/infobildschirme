import { error, fail, redirect } from '@sveltejs/kit';
import { z } from 'zod';
import { handelnd, mitInhaltsKontext, requireRight } from '#lib/server/guard.ts';
import {
  deleteMedium,
  getMedium,
  InhaltFehler,
  medienKuerzel,
  updateMedium,
} from '#lib/server/inhalte.ts';
import { clientIp } from '#lib/server/request.ts';
import type { Actions, PageServerLoad } from './$types';
import { umzugAktion, umzugDaten } from '#lib/server/umzug-seite.ts';

function id(params: { id: string }): string {
  if (!z.uuid().safeParse(params.id).success) error(404, 'Dieses Medium gibt es nicht.');
  return params.id;
}

export const load: PageServerLoad = async ({ locals, params }) => {
  const a = requireRight(locals, 'inhalte');
  const m = await mitInhaltsKontext(a, (c) => getMedium(c, id(params)));
  if (!m) error(404, 'Dieses Medium gibt es nicht.');
  return {
    umzug: await umzugDaten(a, 'medium', m.id, m.bereich_id),
    medium: {
      id: m.id,
      kuerzel: medienKuerzel(m.nummer),
      name: m.name,
      art: m.art,
      status: m.status,
      fehler: m.fehler,
      bereich: m.bereich,
      fokus_x: m.fokus_x,
      fokus_y: m.fokus_y,
      original:
        m.original_breite && m.original_hoehe
          ? { breite: m.original_breite, hoehe: m.original_hoehe }
          : null,
      varianten: m.varianten,
      dauer_ms: m.dauer_ms,
      playlists: m.playlists,
      erstellt_am: m.erstellt_am.toISOString(),
    },
  };
};

const prozent = z.coerce
  .number({ error: 'Gib eine Zahl ein.' })
  .min(0, 'Der Fokuspunkt liegt zwischen 0 und 100 %.')
  .max(100, 'Der Fokuspunkt liegt zwischen 0 und 100 %.');

const schema = z.object({
  name: z.string().trim().min(1, 'Gib einen Namen ein.').max(120, 'Der Name ist zu lang.'),
  fokus_x: prozent.optional(),
  fokus_y: prozent.optional(),
});

export const actions: Actions = {
  speichern: async (event) => {
    const a = requireRight(event.locals, 'inhalte');
    const raw = Object.fromEntries(await event.request.formData());
    const parsed = schema.safeParse(raw);
    if (!parsed.success) {
      const issue = parsed.error.issues[0];
      return fail(400, {
        feld: String(issue?.path[0] ?? ''),
        fehler: issue?.message ?? 'Eingabe prüfen.',
      });
    }
    const { name, fokus_x, fokus_y } = parsed.data;
    const fokus =
      fokus_x !== undefined && fokus_y !== undefined
        ? { x: fokus_x / 100, y: fokus_y / 100 }
        : undefined;
    try {
      await mitInhaltsKontext(a, (c) =>
        updateMedium(c, id(event.params), { name, fokus }, handelnd(a), clientIp(event)),
      );
    } catch (err) {
      if (err instanceof InhaltFehler) return fail(400, { feld: '', fehler: err.message });
      throw err;
    }
    return { toast: 'Gespeichert.' };
  },

  loeschen: async (event) => {
    const a = requireRight(event.locals, 'inhalte');
    try {
      await mitInhaltsKontext(a, (c) =>
        deleteMedium(c, id(event.params), handelnd(a), clientIp(event)),
      );
    } catch (err) {
      if (err instanceof InhaltFehler) return fail(400, { feld: '', fehler: err.message });
      throw err;
    }
    redirect(303, '/inhalte/medien?geloescht=1');
  },
  // In anderen Bereich (from 0.75.0, IT only)
  bereichKopieren: (event) => umzugAktion(event, 'medium', id(event.params), 'kopieren'),
  bereichVerschieben: (event) => umzugAktion(event, 'medium', id(event.params), 'verschieben'),
};
