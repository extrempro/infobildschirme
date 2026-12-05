import { fail } from '@sveltejs/kit';
import { istUhrzeit } from '@infobildschirme/schedule';
import { z } from 'zod';
import { handelnd, mitInhaltsKontext, requireRight } from '#lib/server/guard.ts';
import {
  createEintrag,
  deleteEintrag,
  InhaltFehler,
  listPlaylists,
  listZeitplaene,
  setAbschaltzeit,
} from '#lib/server/inhalte.ts';
import { clientIp } from '#lib/server/request.ts';
import type { Actions, PageServerLoad } from './$types';

export const load: PageServerLoad = async ({ locals, url }) => {
  const a = requireRight(locals, 'inhalte');
  const { gruppen, playlists } = await mitInhaltsKontext(a, async (c) => ({
    gruppen: await listZeitplaene(c),
    playlists: await listPlaylists(c),
  }));
  const vorwahl = url.searchParams.get('playlist');
  return {
    gruppen,
    playlists: playlists.map((p) => ({ id: p.id, name: p.name, bereich_id: p.bereich_id })),
    vorwahl: playlists.some((p) => p.id === vorwahl) ? vorwahl : null,
    mehrereBereiche: new Set(gruppen.map((g) => g.bereich_id)).size > 1,
  };
};

const uhrzeit = (meldung: string) => z.string().refine(istUhrzeit, meldung);

const abschaltSchema = z.object({
  gruppe: z.uuid('Diese Gruppe gibt es nicht.'),
  aus_ab: z.string(),
  an_um: z.string(),
  wochenende: z.string().optional(),
});

const eintragSchema = z.object({
  gruppe: z.uuid('Diese Gruppe gibt es nicht.'),
  playlist: z.uuid('Wähle eine Playlist.'),
  von: uhrzeit('Gib den Beginn als Uhrzeit ein, z. B. 07:00.'),
  bis: uhrzeit('Gib das Ende als Uhrzeit ein, z. B. 22:00.'),
});

function issue(err: z.ZodError) {
  const i = err.issues[0];
  return { feld: String(i?.path[0] ?? ''), fehler: i?.message ?? 'Eingabe prüfen.' };
}

export const actions: Actions = {
  abschaltzeit: async (event) => {
    const a = requireRight(event.locals, 'inhalte');
    const raw = Object.fromEntries(await event.request.formData());
    const parsed = abschaltSchema.safeParse(raw);
    const gruppe = String(raw.gruppe ?? '');
    if (!parsed.success) return fail(400, { form: 'abschaltzeit', gruppe, ...issue(parsed.error) });
    const { aus_ab, an_um, wochenende } = parsed.data;
    const leer = aus_ab === '' && an_um === '';
    if (!leer && (!istUhrzeit(aus_ab) || !istUhrzeit(an_um))) {
      return fail(400, {
        form: 'abschaltzeit',
        gruppe,
        feld: istUhrzeit(aus_ab) ? 'an_um' : 'aus_ab',
        fehler: 'Gib beide Uhrzeiten ein oder lass beide leer (keine Abschaltzeit).',
      });
    }
    if (leer && wochenende) {
      return fail(400, {
        form: 'abschaltzeit',
        gruppe,
        feld: 'aus_ab',
        fehler: 'Für „Am Wochenende aus“ gib auch die Uhrzeiten für die Nacht ein.',
      });
    }
    try {
      await mitInhaltsKontext(a, (c) =>
        setAbschaltzeit(
          c,
          parsed.data.gruppe,
          leer ? null : { aus_ab, an_um, wochenende: wochenende === 'on' },
          handelnd(a),
          clientIp(event),
        ),
      );
    } catch (err) {
      if (err instanceof InhaltFehler) {
        return fail(400, { form: 'abschaltzeit', gruppe, feld: 'aus_ab', fehler: err.message });
      }
      throw err;
    }
    return { toast: leer ? 'Abschaltzeit entfernt.' : 'Abschaltzeit gespeichert.' };
  },

  eintrag: async (event) => {
    const a = requireRight(event.locals, 'inhalte');
    const raw = Object.fromEntries(await event.request.formData());
    const gruppe = String(raw.gruppe ?? '');
    const werte = {
      playlist: String(raw.playlist ?? ''),
      von: String(raw.von ?? ''),
      bis: String(raw.bis ?? ''),
    };
    const parsed = eintragSchema.safeParse(raw);
    if (!parsed.success)
      return fail(400, { form: 'eintrag', gruppe, werte, ...issue(parsed.error) });
    try {
      const r = await mitInhaltsKontext(a, (c) =>
        createEintrag(
          c,
          {
            gruppeId: parsed.data.gruppe,
            playlistId: parsed.data.playlist,
            von: parsed.data.von,
            bis: parsed.data.bis,
          },
          handelnd(a),
          clientIp(event),
        ),
      );
      return { toast: 'Eintrag angelegt.', gruppe, warnung: r.warnung };
    } catch (err) {
      if (err instanceof InhaltFehler) {
        return fail(400, { form: 'eintrag', gruppe, werte, feld: 'von', fehler: err.message });
      }
      throw err;
    }
  },

  beenden: async (event) => {
    const a = requireRight(event.locals, 'inhalte');
    const id = String((await event.request.formData()).get('eintrag') ?? '');
    if (!z.uuid().safeParse(id).success)
      return fail(400, { form: 'liste', fehler: 'Diesen Eintrag gibt es nicht.' });
    try {
      await mitInhaltsKontext(a, (c) => deleteEintrag(c, id, handelnd(a), clientIp(event)));
    } catch (err) {
      if (err instanceof InhaltFehler) return fail(400, { form: 'liste', fehler: err.message });
      throw err;
    }
    return { toast: 'Eintrag beendet.' };
  },
};
