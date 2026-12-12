import { fail, redirect } from '@sveltejs/kit';
import {
  BereichFehler,
  bereichSchema,
  createBereich,
  FUNKTION_TEXT,
  kuerzelSchema,
} from '#lib/server/bereiche.ts';
import { FUNKTIONEN } from '#lib/server/auth/rights.ts';
import { handelnd, mitKontext, requireRight } from '#lib/server/guard.ts';
import { clientIp } from '#lib/server/request.ts';
import type { Actions, PageServerLoad } from './$types';

// New area (from 0.61.0): name, short name, functions. Only the IT.
export const load: PageServerLoad = ({ locals }) => {
  requireRight(locals, 'verwaltung');
  return { funktionen: FUNKTIONEN.map((f) => ({ wert: f, ...FUNKTION_TEXT[f] })) };
};

export const actions: Actions = {
  default: async (event) => {
    const a = requireRight(event.locals, 'verwaltung');
    const form = await event.request.formData();
    const werte = {
      name: String(form.get('name') ?? ''),
      kuerzel: String(form.get('kuerzel') ?? ''),
      beschreibung: String(form.get('beschreibung') ?? ''),
      funktionen: form.getAll('funktion').map(String),
    };
    const g = bereichSchema.safeParse(werte);
    if (!g.success) {
      const i = g.error.issues[0]!;
      return fail(400, { werte, feld: String(i.path[0] ?? ''), fehler: i.message });
    }
    const k = kuerzelSchema.safeParse(werte.kuerzel);
    if (!k.success)
      return fail(400, { werte, feld: 'kuerzel', fehler: k.error.issues[0]!.message });
    let id: string;
    try {
      id = await mitKontext(a, (c) =>
        createBereich(c, { ...g.data, kuerzel: k.data }, handelnd(a), clientIp(event)),
      );
    } catch (err) {
      if (err instanceof BereichFehler) {
        return fail(400, {
          werte,
          feld: /Kürzel/.test(err.message) ? 'kuerzel' : 'name',
          fehler: err.message,
        });
      }
      throw err;
    }
    redirect(303, `/verwaltung/bereiche/${id}?neu=1`);
  },
};
