import { fail } from '@sveltejs/kit';
import { istUhrzeit, type Wochentag } from '@infobildschirme/schedule';
import { z } from 'zod';
import { handelnd, mitInhaltsKontext, requireRight } from '#lib/server/guard.ts';
import {
  createAusnahme,
  createEintrag,
  deleteAusnahme,
  deleteEintrag,
  listAusnahmen,
  InhaltFehler,
  listPlaylists,
  listZeitplaene,
  setAbschaltzeit,
  type NeuerEintrag,
} from '#lib/server/inhalte.ts';
import { clientIp } from '#lib/server/request.ts';
import { tageAusFormular } from '#lib/tage.ts';
import type { Actions, PageServerLoad } from './$types';

export const load: PageServerLoad = async ({ locals, url }) => {
  const a = requireRight(locals, 'inhalte');
  const { gruppen, playlists, ausnahmen } = await mitInhaltsKontext(a, async (c) => ({
    gruppen: await listZeitplaene(c),
    playlists: await listPlaylists(c),
    ausnahmen: await listAusnahmen(c),
  }));
  const vorwahl = url.searchParams.get('playlist');
  const bereiche = [
    ...new Map(gruppen.map((g) => [g.bereich_id, { id: g.bereich_id, name: g.bereich }])).values(),
  ];
  return {
    gruppen,
    ausnahmen,
    bereiche,
    playlists: playlists.map((p) => ({ id: p.id, name: p.name, bereich_id: p.bereich_id })),
    vorwahl: playlists.some((p) => p.id === vorwahl) ? vorwahl : null,
    mehrereBereiche: new Set(gruppen.map((g) => g.bereich_id)).size > 1,
  };
};

const uhrzeit = (meldung: string) => z.string().refine(istUhrzeit, meldung);

const abschaltSchema = z.object({
  gruppe: z.uuid('Diese Gruppe gibt es nicht.'),
  aus_ab: z.string().default(''),
  an_um: z.string().default(''),
  wochenende: z.string().optional(),
  verlaengern: z.string().optional(),
  modus: z.enum(['keine', 'zeit']).optional(),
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

function neuerEintrag(d: z.infer<typeof eintragSchema>, tage: Wochentag[]): NeuerEintrag {
  const ids = { gruppeId: d.gruppe, playlistId: d.playlist };
  if (d.art === 'spielplan') return { ...ids, art: 'spielplan', tage };
  if (d.art === 'sonder') return { ...ids, art: 'sonder', datum: d.datum, von: d.von, bis: d.bis };
  return { ...ids, art: 'fest', tage, von: d.von, bis: d.bis };
}

const ausnahmeSchema = z
  .object({
    name: z
      .string()
      .trim()
      .min(1, 'Gib einen Namen ein, z. B. „Heiligabend“.')
      .max(80, 'Der Name hat höchstens 80 Zeichen.'),
    ziel: z.string().min(1, 'Wähle, für wen die Ausnahme gilt.'),
    von: z.iso.date('Gib den ersten Tag ein.'),
    bis: z.iso.date('Gib den letzten Tag ein.'),
    wirkung: z.enum(['wochenplan', 'rueckfall', 'aus'], 'Wähle, was an diesen Tagen gilt.'),
  })
  .refine((d) => d.von <= d.bis, { path: ['bis'], message: 'Das Ende liegt vor dem Beginn.' });

/** Target „bereich:<id>“ (all groups) or „gruppe:<id>“. */
function ziel(roh: string): { bereichId: string; gruppeId: string | null } | null {
  const [art, id] = roh.split(':');
  if (!z.uuid().safeParse(id).success) return null;
  return art === 'bereich'
    ? { bereichId: id!, gruppeId: null }
    : art === 'gruppe'
      ? { bereichId: '', gruppeId: id! }
      : null;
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
    const { aus_ab, an_um, modus } = parsed.data;
    // „Keine Abschaltzeit“ ignores the hidden fields (explicit choice since 0.58.0)
    const wochenende = modus === 'keine' ? undefined : parsed.data.wochenende;
    const verlaengern = modus === 'keine' ? undefined : parsed.data.verlaengern;
    const leer = modus === 'keine' || (aus_ab === '' && an_um === '');
    if (modus === 'zeit' && aus_ab === '' && an_um === '') {
      return fail(400, {
        form: 'abschaltzeit',
        gruppe,
        feld: 'aus_ab',
        fehler: 'Gib die Uhrzeiten ein oder wähle „Keine Abschaltzeit“.',
      });
    }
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
    const formular = await event.request.formData();
    const raw = Object.fromEntries(formular);
    const gruppe = String(raw.gruppe ?? '');
    const werte = {
      tage_wahl: String(raw.tage_wahl ?? 'taeglich'),
      tage: formular.getAll('tag').map(Number),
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
    const tage = tageAusFormular(formular);
    if ('fehler' in tage) {
      return fail(400, { form: 'eintrag', gruppe, werte, feld: 'tage', fehler: tage.fehler });
    }
    try {
      const r = await mitInhaltsKontext(a, (c) =>
        createEintrag(c, neuerEintrag(parsed.data, tage), handelnd(a), clientIp(event)),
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

  ausnahme: async (event) => {
    const a = requireRight(event.locals, 'inhalte');
    const raw = Object.fromEntries(await event.request.formData());
    const werte = {
      name: String(raw.name ?? ''),
      ziel: String(raw.ziel ?? ''),
      von: String(raw.von ?? ''),
      bis: String(raw.bis ?? ''),
      wirkung: String(raw.wirkung ?? ''),
    };
    const parsed = ausnahmeSchema.safeParse(raw);
    if (!parsed.success) return fail(400, { form: 'ausnahme', werte, ...issue(parsed.error) });
    const z_ = ziel(parsed.data.ziel);
    if (!z_) {
      return fail(400, {
        form: 'ausnahme',
        werte,
        feld: 'ziel',
        fehler: 'Wähle, für wen die Ausnahme gilt.',
      });
    }
    try {
      await mitInhaltsKontext(a, async (c) => {
        let bereichId = z_.bereichId;
        if (z_.gruppeId) {
          const g = (await listZeitplaene(c)).find((x) => x.id === z_.gruppeId);
          if (!g) throw new InhaltFehler('Diese Gruppe gibt es nicht mehr.');
          bereichId = g.bereich_id;
        }
        await createAusnahme(
          c,
          {
            bereichId,
            gruppeId: z_.gruppeId,
            name: parsed.data.name,
            von: parsed.data.von,
            bis: parsed.data.bis,
            wirkung: parsed.data.wirkung,
          },
          handelnd(a),
          clientIp(event),
        );
      });
    } catch (err) {
      if (err instanceof InhaltFehler) {
        const feld = /Name/.test(err.message)
          ? 'name'
          : /Gruppe|Bereich/.test(err.message)
            ? 'ziel'
            : 'von';
        return fail(400, { form: 'ausnahme', werte, feld, fehler: err.message });
      }
      throw err;
    }
    return { toast: 'Ausnahme angelegt.' };
  },

  ausnahme_loeschen: async (event) => {
    const a = requireRight(event.locals, 'inhalte');
    const id = String((await event.request.formData()).get('ausnahme') ?? '');
    if (!z.uuid().safeParse(id).success)
      return fail(400, { form: 'ausnahmen', fehler: 'Diese Ausnahme gibt es nicht.' });
    try {
      await mitInhaltsKontext(a, (c) => deleteAusnahme(c, id, handelnd(a), clientIp(event)));
    } catch (err) {
      if (err instanceof InhaltFehler) return fail(400, { form: 'ausnahmen', fehler: err.message });
      throw err;
    }
    return { toast: 'Ausnahme gelöscht.' };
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
