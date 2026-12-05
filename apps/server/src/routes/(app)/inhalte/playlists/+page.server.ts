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

export const load: PageServerLoad = async ({ locals }) => {
  const a = requireRight(locals, 'inhalte');
  const ids = inhaltsBereiche(a.zugriff);
  const playlists = await mitInhaltsKontext(a, listPlaylists);
  return {
    playlists: playlists.map((p) => ({
      id: p.id,
      kuerzel: playlistKuerzel(p.nummer),
      name: p.name,
      ausrichtung: p.ausrichtung,
      bereich: p.bereich,
      folien: p.folien,
      dauer_ms: p.dauer_ms,
      zuweisungen: p.zuweisungen,
    })),
    bereiche: a.zugriff.bereiche
      .filter((b) => ids.includes(b.id))
      .map((b) => ({ id: b.id, name: b.name })),
  };
};

const schema = z.object({
  name: z.string().trim().min(1, 'Gib einen Namen ein.').max(80, 'Der Name ist zu lang.'),
  ausrichtung: z.enum(AUSRICHTUNGEN, 'Wähle eine Ausrichtung.'),
  bereich: z.uuid('Wähle einen Bereich.'),
});

export const actions: Actions = {
  anlegen: async (event) => {
    const a = requireRight(event.locals, 'inhalte');
    const raw = Object.fromEntries(await event.request.formData());
    const werte = { name: String(raw.name ?? ''), ausrichtung: String(raw.ausrichtung ?? '') };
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
          },
          handelnd(a),
          clientIp(event),
        ),
      ));
    } catch (err) {
      if (err instanceof InhaltFehler)
        return fail(400, { werte, feld: 'name', fehler: err.message });
      throw err;
    }
    redirect(303, `/inhalte/playlists/${id}?neu=1`);
  },
};
