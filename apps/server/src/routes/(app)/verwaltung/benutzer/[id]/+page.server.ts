import { error, fail } from '@sveltejs/kit';
import { z } from 'zod';
import { EinladungsFehler, resetAccess } from '#lib/server/auth/einladungen.ts';
import { loadMethoden } from '#lib/server/auth/local.ts';
import { BEREICHS_ROLLEN, ROLLEN_NAMEN, rolleText } from '#lib/server/auth/rights.ts';
import { handelnd, mitKontext, requireRight } from '#lib/server/guard.ts';
import { clientIp } from '#lib/server/request.ts';
import { settings } from '#lib/server/settings.ts';
import {
  addRolle,
  getBenutzer,
  listStandorte,
  listZuweisungen,
  removeRolle,
  VerwaltungsFehler,
} from '#lib/server/verwaltung.ts';
import type { Actions, PageServerLoad } from './$types';

const uuid = z.uuid();

export const load: PageServerLoad = async ({ locals, params }) => {
  const a = requireRight(locals, 'verwaltung');
  if (!uuid.safeParse(params.id).success) error(404, 'Dieses Konto gibt es nicht.');
  return mitKontext(a, async (c) => {
    const b = await getBenutzer(c, params.id);
    if (!b) error(404, 'Dieses Konto gibt es nicht.');
    const zuweisungen = await listZuweisungen(c, b.id);
    const standorte = await listStandorte(c);
    const methoden = await loadMethoden(c, b.id);
    return {
      konto: {
        id: b.id,
        anzeigename: b.anzeigename,
        email: b.email,
        art: b.art,
        eingerichtet: b.eingerichtet,
        gesperrtBis:
          b.gesperrt_bis && b.gesperrt_bis.getTime() > Date.now() ? b.gesperrt_bis : null,
        letzteAnmeldung: b.letzte_anmeldung,
        methoden,
      },
      rollen: zuweisungen.map((z) => ({
        id: z.id,
        text: rolleText(z, a.zugriff.bereiche, standorte),
        entfernbar: z.quelle !== 'sso',
        quelle: z.quelle,
      })),
      // „Ansicht als …“ (from 0.65.0): not for the IT and not for oneself
      ansichtMoeglich:
        b.id !== a.sitzung.benutzer.id &&
        zuweisungen.length > 0 &&
        !zuweisungen.some((z) => z.rolle === 'verwaltung'),
      rollenAuswahl: BEREICHS_ROLLEN.map((r) => ({ wert: r, name: ROLLEN_NAMEN[r] })),
      bereiche: a.zugriff.bereiche.map((x) => ({ id: x.id, name: x.name })),
    };
  });
};

const rolleSchema = z.object({ rolle: z.enum(BEREICHS_ROLLEN), bereich: z.uuid() });

export const actions: Actions = {
  rolleHinzufuegen: async (event) => {
    const a = requireRight(event.locals, 'verwaltung');
    const parsed = rolleSchema.safeParse(Object.fromEntries(await event.request.formData()));
    if (!parsed.success) return fail(400, { fehler: 'Wähle eine Rolle und einen Bereich.' });
    try {
      await mitKontext(a, (c) =>
        addRolle(
          c,
          event.params.id,
          parsed.data.rolle,
          parsed.data.bereich,
          handelnd(a),
          clientIp(event),
        ),
      );
    } catch (err) {
      if (err instanceof VerwaltungsFehler) return fail(400, { fehler: err.message });
      throw err;
    }
    return { toast: 'Rolle hinzugefügt.' };
  },

  rolleEntfernen: async (event) => {
    const a = requireRight(event.locals, 'verwaltung');
    const id = String((await event.request.formData()).get('zuweisung') ?? '');
    if (!uuid.safeParse(id).success)
      return fail(400, { fehler: 'Diese Rolle gibt es nicht mehr.' });
    try {
      await mitKontext(a, (c) => removeRolle(c, event.params.id, id, handelnd(a), clientIp(event)));
    } catch (err) {
      if (err instanceof VerwaltungsFehler) return fail(400, { fehler: err.message });
      throw err;
    }
    return { toast: 'Rolle entfernt.' };
  },

  zuruecksetzen: async (event) => {
    const a = requireRight(event.locals, 'verwaltung');
    let token: string;
    try {
      token = await mitKontext(a, (c) =>
        resetAccess(c, event.params.id, handelnd(a), clientIp(event)),
      );
    } catch (err) {
      if (err instanceof EinladungsFehler) return fail(400, { fehler: err.message });
      throw err;
    }
    return {
      toast: 'Zugang zurückgesetzt.',
      link: new URL(`/einladung/${token}`, settings().publicUrl).toString(),
    };
  },
};
