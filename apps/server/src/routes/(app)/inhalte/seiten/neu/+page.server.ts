import { fail, redirect } from '@sveltejs/kit';
import { z } from 'zod';
import { inhaltsBereiche } from '#lib/server/auth/rights.ts';
import { handelnd, mitInhaltsKontext, requireRight } from '#lib/server/guard.ts';
import { InhaltFehler } from '#lib/server/inhalte.ts';
import { clientIp } from '#lib/server/request.ts';
import {
  createSeite,
  RASTER,
  RASTER_TEXT,
  RASTER_ZONEN,
  SEITE_DAUER_MS,
  type SeitenZone,
} from '#lib/server/seiten.ts';
import type { Actions, PageServerLoad } from './$types';

// New page, step 1 (from 0.54.0): name, area and grid; the zones follow on the next page.
export const load: PageServerLoad = async ({ locals }) => {
  const a = requireRight(locals, 'inhalte');
  const ids = inhaltsBereiche(a.zugriff);
  return {
    bereiche: a.zugriff.bereiche
      .filter((b) => ids.includes(b.id))
      .map((b) => ({ id: b.id, name: b.name })),
    raster: RASTER.map((r) => ({ wert: r, text: RASTER_TEXT[r] })),
  };
};

const schema = z.object({
  name: z.string().trim().min(1, 'Gib einen Namen ein.').max(80, 'Der Name ist zu lang.'),
  raster: z.enum(RASTER, 'Wähle ein Raster.'),
  bereich: z.uuid('Wähle einen Bereich.'),
});

export const actions: Actions = {
  default: async (event) => {
    const a = requireRight(event.locals, 'inhalte');
    const raw = Object.fromEntries(await event.request.formData());
    const werte = { name: String(raw.name ?? ''), raster: String(raw.raster ?? 'vollbild') };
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
    // Start: the name as title in the content zones, clock and logo in the foot.
    const zonen: SeitenZone[] = RASTER_ZONEN[parsed.data.raster].map((id) =>
      id === 'fuss'
        ? { art: 'fuss', vorstellung: false, uhr: true, adresse: false, logo: true }
        : { art: 'text', oberzeile: null, titel: parsed.data.name, text: null, hinweis: null },
    );
    let id: string;
    try {
      ({ id } = await mitInhaltsKontext(a, (c) =>
        createSeite(
          c,
          parsed.data.bereich,
          {
            name: parsed.data.name,
            raster: parsed.data.raster,
            dauer_s: SEITE_DAUER_MS / 1000,
            zonen,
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
    redirect(303, `/inhalte/seiten/${id}?neu=1`);
  },
};
