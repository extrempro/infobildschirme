import { error, fail, redirect } from '@sveltejs/kit';
import { z } from 'zod';
import { FUNKTIONEN, ROLLEN_NAMEN, type Funktion, type Rolle } from '#lib/server/auth/rights.ts';
import {
  archivieren,
  BereichFehler,
  bereichSchema,
  FUNKTION_TEXT,
  getBereich,
  inBenutzung,
  loeschen,
  reaktivieren,
  updateBereich,
} from '#lib/server/bereiche.ts';
import { handelnd, mitKontext, requireRight } from '#lib/server/guard.ts';
import { clientIp } from '#lib/server/request.ts';
import type { Actions, PageServerLoad, RequestEvent } from './$types';

// One area: name, description, functions, sign-in groups, archive/delete.
function bereichId(params: { id: string }): string {
  if (!z.uuid().safeParse(params.id).success) error(404, 'Diesen Bereich gibt es nicht.');
  return params.id;
}

export const load: PageServerLoad = async ({ locals, params }) => {
  const a = requireRight(locals, 'verwaltung');
  const id = bereichId(params);
  const d = await mitKontext(a, async (c) => {
    const b = await getBereich(c, id);
    return b ? { b, benutzung: await inBenutzung(c, id) } : null;
  });
  if (!d) error(404, 'Diesen Bereich gibt es nicht.');
  const { b, benutzung } = d;
  return {
    bereich: {
      id: b.id,
      kuerzel: b.kuerzel,
      name: b.name,
      beschreibung: b.beschreibung ?? '',
      funktionen: b.funktionen as string[],
      archiviert_am: b.archiviert_am,
      erstellt_am: b.erstellt_am,
      bildschirme: b.bildschirme,
      gruppen: b.gruppen,
      anmeldung: b.anmeldung.map((x) => ({
        gruppe: x.gruppe,
        rolle: ROLLEN_NAMEN[x.rolle as Rolle] ?? x.rolle,
      })),
    },
    funktionen: FUNKTIONEN.map((f) => ({ wert: f, ...FUNKTION_TEXT[f] })),
    warnungen: Object.fromEntries(
      Object.entries(benutzung).flatMap(([f, x]) => (x ? [[f, x.text]] : [])),
    ) as Record<string, string>,
  };
};

async function mit(event: RequestEvent, fn: Parameters<typeof mitKontext>[1]) {
  const a = requireRight(event.locals, 'verwaltung');
  try {
    await mitKontext(a, fn);
    return null;
  } catch (err) {
    if (err instanceof BereichFehler) return err.message;
    throw err;
  }
}

export const actions: Actions = {
  speichern: async (event) => {
    const a = requireRight(event.locals, 'verwaltung');
    const id = bereichId(event.params);
    const form = await event.request.formData();
    const werte = {
      name: String(form.get('name') ?? ''),
      beschreibung: String(form.get('beschreibung') ?? ''),
      funktionen: form.getAll('funktion').map(String),
    };
    const g = bereichSchema.safeParse(werte);
    if (!g.success) {
      const i = g.error.issues[0]!;
      return fail(400, { werte, feld: String(i.path[0] ?? ''), fehler: i.message });
    }
    // switching off something that runs: ask first
    if (form.get('bestaetigt') !== '1') {
      const warnung = await mitKontext(a, async (c) => {
        const b = await getBereich(c, id);
        if (!b) return [];
        const benutzung = await inBenutzung(c, id);
        return b.funktionen
          .filter((f) => !g.data.funktionen.includes(f))
          .flatMap((f: Funktion) =>
            benutzung[f]
              ? [`${FUNKTION_TEXT[f].name}: ${benutzung[f].text}`]
              : f === 'notfall'
                ? // safety: switching the emergency off is always confirmed
                  ['Notfall: Danach kann in diesem Bereich niemand mehr einen Notfall auslösen.']
                : [],
          );
      });
      if (warnung.length > 0) return fail(409, { werte, warnung });
    }
    const fehler = await mit(event, (c) =>
      updateBereich(c, id, g.data, handelnd(a), clientIp(event)),
    );
    if (fehler) return fail(400, { werte, feld: 'name', fehler });
    return { toast: 'Bereich gespeichert.' };
  },

  archivieren: async (event) => {
    const a = requireRight(event.locals, 'verwaltung');
    const fehler = await mit(event, (c) =>
      archivieren(c, bereichId(event.params), handelnd(a), clientIp(event)),
    );
    if (fehler) return fail(400, { fehler });
    return { toast: 'Bereich archiviert. Niemand kann sich mehr dafür anmelden.' };
  },

  reaktivieren: async (event) => {
    const a = requireRight(event.locals, 'verwaltung');
    const fehler = await mit(event, (c) =>
      reaktivieren(c, bereichId(event.params), handelnd(a), clientIp(event)),
    );
    if (fehler) return fail(400, { fehler });
    return { toast: 'Bereich wieder aktiv.' };
  },

  loeschen: async (event) => {
    const a = requireRight(event.locals, 'verwaltung');
    const fehler = await mit(event, (c) =>
      loeschen(c, bereichId(event.params), handelnd(a), clientIp(event)),
    );
    if (fehler) return fail(400, { fehler });
    redirect(303, '/verwaltung/bereiche?geloescht=1');
  },
};
