import { fail, redirect } from '@sveltejs/kit';
import { z } from 'zod';
import { inhaltsBereiche } from '#lib/server/auth/rights.ts';
import { handelnd, mitInhaltsKontext, requireRight } from '#lib/server/guard.ts';
import {
  AUSRICHTUNGEN,
  createPlaylist,
  InhaltFehler,
  listPlaylists,
  playlistKuerzel,
} from '#lib/server/inhalte.ts';
import { clientIp } from '#lib/server/request.ts';
import type { Actions, PageServerLoad } from './$types';

// Playlist assistant, step 1 „Grunddaten“ (spec 7.2): name, format, empty or a copy.
export const load: PageServerLoad = async ({ locals }) => {
  const a = requireRight(locals, 'inhalte');
  const ids = inhaltsBereiche(a.zugriff);
  const playlists = await mitInhaltsKontext(a, listPlaylists);
  return {
    bereiche: a.zugriff.bereiche
      .filter((b) => ids.includes(b.id))
      .map((b) => ({ id: b.id, name: b.name })),
    vorlagen: playlists
      .filter((p) => ids.includes(p.bereich_id))
      .map((p) => ({
        id: p.id,
        name: `${p.name} (${playlistKuerzel(p.nummer)}, ${p.folien === 1 ? '1 Folie' : `${p.folien} Folien`})`,
        bereich_id: p.bereich_id,
      })),
  };
};

const schema = z.object({
  name: z.string().trim().min(1, 'Gib einen Namen ein.').max(80, 'Der Name ist zu lang.'),
  ausrichtung: z.enum(AUSRICHTUNGEN, 'Wähle eine Ausrichtung.'),
  bereich: z.uuid('Wähle einen Bereich.'),
  kopie: z.union([z.literal(''), z.uuid('Wähle eine Playlist zum Kopieren.')]).optional(),
});

export const actions: Actions = {
  default: async (event) => {
    const a = requireRight(event.locals, 'inhalte');
    const raw = Object.fromEntries(await event.request.formData());
    const werte = {
      name: String(raw.name ?? ''),
      ausrichtung: String(raw.ausrichtung ?? ''),
      kopie: String(raw.kopie ?? ''),
    };
    const parsed = schema.safeParse(raw);
    if (!parsed.success) {
      const issue = parsed.error.issues[0];
      return fail(400, {
        werte,
        feld: String(issue?.path[0] ?? ''),
        fehler: issue?.message ?? 'Eingabe prüfen.',
      });
    }
    if (!inhaltsBereiche(a.zugriff).includes(parsed.data.bereich)) {
      return fail(403, {
        werte,
        feld: 'bereich',
        fehler: 'In diesem Bereich darfst du nichts anlegen.',
      });
    }
    let id: string;
    try {
      ({ id } = await mitInhaltsKontext(a, (c) =>
        createPlaylist(
          c,
          {
            bereichId: parsed.data.bereich,
            name: parsed.data.name,
            ausrichtung: parsed.data.ausrichtung,
            kopieVon: parsed.data.kopie || null,
          },
          handelnd(a),
          clientIp(event),
        ),
      ));
    } catch (err) {
      if (err instanceof InhaltFehler)
        return fail(400, {
          werte,
          feld: /Kopieren/.test(err.message) ? 'kopie' : 'name',
          fehler: err.message,
        });
      throw err;
    }
    redirect(303, `/inhalte/playlists/${id}?neu=1`);
  },
};
