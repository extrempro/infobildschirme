import { error, fail, redirect } from '@sveltejs/kit';
import { z } from 'zod';
import { BildschirmFehler, deleteStandort } from '#lib/server/bildschirme.ts';
import { STATUS_TEXT } from '#lib/server/bildschirm-status.ts';
import { handelnd, mitKontext, requireRight } from '#lib/server/guard.ts';
import { clientIp } from '#lib/server/request.ts';
import {
  bildschirmeVerschieben,
  standortDetail,
  standortSchema,
  updateStandort,
} from '#lib/server/standorte.ts';
import type { Actions, PageServerLoad } from './$types';

// One location (from 0.91.0): its screens by group, renaming, moving screens elsewhere, who
// may look after it, deleting when empty.
function id(params: { id: string }): string {
  if (!z.uuid().safeParse(params.id).success) error(404, 'Diesen Standort gibt es nicht.');
  return params.id;
}

export const load: PageServerLoad = async ({ locals, params }) => {
  const a = requireRight(locals, 'verwaltung');
  const { d, andere } = await mitKontext(a, async (c) => ({
    d: await standortDetail(c, id(params)),
    andere: (
      await c.query<{ id: string; name: string }>(
        'SELECT id, name FROM standorte WHERE id <> $1 ORDER BY lower(name)',
        [params.id],
      )
    ).rows,
  }));
  if (!d) error(404, 'Diesen Standort gibt es nicht.');
  return {
    standort: {
      ...d,
      gruppen: d.gruppen.map((g) => ({
        ...g,
        bildschirme: g.bildschirme.map((b) => ({ ...b, statusText: STATUS_TEXT[b.status] })),
      })),
    },
    andere,
  };
};

export const actions: Actions = {
  speichern: async (event) => {
    const a = requireRight(event.locals, 'verwaltung');
    const raw = Object.fromEntries(await event.request.formData());
    const werte = { kuerzel: String(raw.kuerzel ?? ''), name: String(raw.name ?? '') };
    const parsed = standortSchema.safeParse(raw);
    if (!parsed.success) {
      const issue = parsed.error.issues[0];
      return fail(400, {
        werte,
        feld: String(issue?.path[0] ?? ''),
        fehler: issue?.message ?? 'Eingabe prüfen.',
      });
    }
    try {
      await mitKontext(a, (c) =>
        updateStandort(c, id(event.params), parsed.data, handelnd(a), clientIp(event)),
      );
    } catch (err) {
      if (err instanceof BildschirmFehler)
        return fail(400, { werte, feld: 'kuerzel', fehler: err.message });
      throw err;
    }
    return { toast: 'Standort gespeichert.' };
  },
  verschieben: async (event) => {
    const a = requireRight(event.locals, 'verwaltung');
    const f = await event.request.formData();
    const bildschirme = f.getAll('bildschirm').map(String);
    const ziel = String(f.get('ziel') ?? '');
    if (
      bildschirme.length === 0 ||
      !bildschirme.every((x) => z.uuid().safeParse(x).success) ||
      !z.uuid().safeParse(ziel).success
    ) {
      return fail(400, { fehler: 'Wähle Bildschirme und einen Standort.' });
    }
    try {
      const n = await mitKontext(a, (c) =>
        bildschirmeVerschieben(
          c,
          id(event.params),
          bildschirme,
          ziel,
          handelnd(a),
          clientIp(event),
        ),
      );
      return { toast: n === 1 ? '1 Bildschirm verschoben.' : `${n} Bildschirme verschoben.` };
    } catch (err) {
      if (err instanceof BildschirmFehler) return fail(400, { fehler: err.message });
      throw err;
    }
  },
  loeschen: async (event) => {
    const a = requireRight(event.locals, 'verwaltung');
    try {
      await mitKontext(a, (c) => deleteStandort(c, id(event.params), handelnd(a), clientIp(event)));
    } catch (err) {
      if (err instanceof BildschirmFehler) return fail(400, { fehler: err.message });
      throw err;
    }
    redirect(303, '/verwaltung/standorte?geloescht');
  },
};
