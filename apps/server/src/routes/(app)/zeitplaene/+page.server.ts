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
  type NeuerEintrag,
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
  verlaengern: z.string().optional(),
});

const basis = {
  gruppe: z.uuid('Diese Gruppe gibt es nicht.'),
  playlist: z.uuid('Wähle eine Playlist.'),
};
const zeiten = {
  von: uhrzeit('Gib den Beginn als Uhrzeit ein, z. B. 07:00.'),
  bis: uhrzeit('Gib das Ende als Uhrzeit ein, z. B. 22:00.'),
};
const eintragSchema = z.discriminatedUnion(
  'art',
  [
    z.object({ art: z.literal('fest'), ...basis, ...zeiten }),
    z.object({ art: z.literal('spielplan'), ...basis }),
    z.object({
      art: z.literal('sonder'),
      ...basis,
      datum: z.iso.date('Gib das Datum ein, z. B. 24.12.'),
      ...zeiten,
    }),
  ],
  { error: 'Wähle, wann der Eintrag läuft.' },
);

function neuerEintrag(d: z.infer<typeof eintragSchema>): NeuerEintrag {
  const ids = { gruppeId: d.gruppe, playlistId: d.playlist };
  if (d.art === 'spielplan') return { ...ids, art: 'spielplan' };
  if (d.art === 'sonder') return { ...ids, art: 'sonder', datum: d.datum, von: d.von, bis: d.bis };
  return { ...ids, art: 'fest', von: d.von, bis: d.bis };
}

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
    const { aus_ab, an_um, wochenende, verlaengern } = parsed.data;
    const leer = aus_ab === '' && an_um === '';
    if (!leer && (!istUhrzeit(aus_ab) || !istUhrzeit(an_um))) {
      return fail(400, {
        form: 'abschaltzeit',
        gruppe,
        feld: istUhrzeit(aus_ab) ? 'an_um' : 'aus_ab',
        fehler: 'Gib beide Uhrzeiten ein oder lass beide leer (keine Abschaltzeit).',
      });
    }
    if (leer && (wochenende || verlaengern)) {
      return fail(400, {
        form: 'abschaltzeit',
        gruppe,
        feld: 'aus_ab',
        fehler: wochenende
          ? 'Für „Am Wochenende aus“ gib auch die Uhrzeiten für die Nacht ein.'
          : 'Für „Bei Vorstellungen an“ gib auch die Uhrzeiten der Abschaltzeit ein.',
      });
    }
    try {
      await mitInhaltsKontext(a, (c) =>
        setAbschaltzeit(
          c,
          parsed.data.gruppe,
          leer
            ? null
            : {
                aus_ab,
                an_um,
                wochenende: wochenende === 'on',
                verlaengern: verlaengern === 'on',
              },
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
      art: String(raw.art ?? 'fest'),
      playlist: String(raw.playlist ?? ''),
      von: String(raw.von ?? ''),
      bis: String(raw.bis ?? ''),
      datum: String(raw.datum ?? ''),
    };
    // Without a choice (form without script) the entry has fixed times.
    const parsed = eintragSchema.safeParse({ art: 'fest', ...raw });
    if (!parsed.success)
      return fail(400, { form: 'eintrag', gruppe, werte, ...issue(parsed.error) });
    try {
      const r = await mitInhaltsKontext(a, (c) =>
        createEintrag(c, neuerEintrag(parsed.data), handelnd(a), clientIp(event)),
      );
      return { toast: 'Eintrag angelegt.', gruppe, warnung: r.warnung };
    } catch (err) {
      if (err instanceof InhaltFehler) {
        const feld = /Datum/.test(err.message) ? 'datum' : 'von';
        return fail(400, { form: 'eintrag', gruppe, werte, feld, fehler: err.message });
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
