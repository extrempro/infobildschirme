import { fail } from '@sveltejs/kit';
import { z } from 'zod';
import {
  createInvitation,
  EinladungsFehler,
  revokeInvitation,
} from '#lib/server/auth/einladungen.ts';
import { BEREICHS_ROLLEN, ROLLEN_NAMEN } from '#lib/server/auth/rights.ts';
import { handelnd, mitKontext, requireRight } from '#lib/server/guard.ts';
import { clientIp } from '#lib/server/request.ts';
import { settings } from '#lib/server/settings.ts';
import { einladungsStatus, listEinladungen } from '#lib/server/verwaltung.ts';
import type { Actions, PageServerLoad } from './$types';

export const load: PageServerLoad = async ({ locals }) => {
  const a = requireRight(locals, 'verwaltung');
  const einladungen = await mitKontext(a, listEinladungen);
  return {
    einladungen: einladungen.map((e) => ({
      id: e.id,
      benutzerId: e.benutzer_id,
      anzeigename: e.anzeigename,
      email: e.email,
      art: e.art,
      erstelltAm: e.erstellt_am,
      laeuftAb: e.laeuft_ab,
      status: einladungsStatus(e),
    })),
    rollen: BEREICHS_ROLLEN.map((r) => ({ wert: r, name: ROLLEN_NAMEN[r] })),
    bereiche: a.zugriff.bereiche.map((b) => ({ id: b.id, name: b.name })),
  };
};

const schema = z.object({
  anzeigename: z.string().trim().min(1, 'Gib einen Namen ein.').max(120, 'Der Name ist zu lang.'),
  email: z.string().trim().toLowerCase().pipe(z.email('Gib eine gültige E-Mail-Adresse ein.')),
  rolle: z.enum(BEREICHS_ROLLEN, 'Wähle eine Rolle.'),
  bereich: z.uuid('Wähle einen Bereich.'),
});

export const actions: Actions = {
  einladen: async (event) => {
    const a = requireRight(event.locals, 'verwaltung');
    const raw = Object.fromEntries(await event.request.formData());
    const parsed = schema.safeParse(raw);
    const werte = { anzeigename: String(raw.anzeigename ?? ''), email: String(raw.email ?? '') };
    if (!parsed.success) {
      const issue = parsed.error.issues[0];
      return fail(400, {
        werte,
        feld: String(issue?.path[0] ?? ''),
        fehler: issue?.message ?? 'Eingabe prüfen.',
      });
    }
    if (!a.zugriff.bereiche.some((b) => b.id === parsed.data.bereich)) {
      return fail(400, { werte, feld: 'bereich', fehler: 'Wähle einen Bereich.' });
    }
    try {
      const { token } = await mitKontext(a, (c) =>
        createInvitation(
          c,
          {
            anzeigename: parsed.data.anzeigename,
            email: parsed.data.email,
            rolle: parsed.data.rolle,
            bereichId: parsed.data.bereich,
          },
          handelnd(a),
          clientIp(event),
        ),
      );
      return {
        toast: 'Einladung erstellt.',
        link: new URL(`/einladung/${token}`, settings().publicUrl).toString(),
      };
    } catch (err) {
      if (err instanceof EinladungsFehler)
        return fail(400, { werte, feld: 'email', fehler: err.message });
      throw err;
    }
  },

  widerrufen: async (event) => {
    const a = requireRight(event.locals, 'verwaltung');
    const id = String((await event.request.formData()).get('einladung') ?? '');
    if (!z.uuid().safeParse(id).success)
      return fail(400, { fehler: 'Diese Einladung gibt es nicht.' });
    const ok = await mitKontext(a, (c) => revokeInvitation(c, id, handelnd(a), clientIp(event)));
    if (!ok) return fail(400, { fehler: 'Die Einladung ist nicht mehr offen.' });
    return { toast: 'Einladung widerrufen.' };
  },
};
