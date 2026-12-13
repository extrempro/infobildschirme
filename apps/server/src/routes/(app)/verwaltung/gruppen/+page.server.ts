import { fail } from '@sveltejs/kit';
import { z } from 'zod';
import { ROLLEN_NAMEN, rolleText, type Rolle } from '#lib/server/auth/rights.ts';
import { handelnd, mitKontext, requireRight } from '#lib/server/guard.ts';
import { clientIp } from '#lib/server/request.ts';
import { settings } from '#lib/server/settings.ts';
import {
  addGruppe,
  listGruppen,
  listStandorte,
  removeGruppe,
  resyncSsoRollen,
  VerwaltungsFehler,
} from '#lib/server/verwaltung.ts';
import type { Actions, PageServerLoad } from './$types';

/** Roles that can come from a group (local editorial accounts only via invitation). */
const GRUPPEN_ROLLEN = [
  'verwaltung',
  'bildschirme_pflegen',
  'redaktion',
  'notfall',
  'wegweiser_schalten',
  'hinweise_schreiben',
] as const satisfies readonly Rolle[];

export const load: PageServerLoad = async ({ locals }) => {
  const a = requireRight(locals, 'verwaltung');
  return mitKontext(a, async (c) => {
    const gruppen = await listGruppen(c);
    const standorte = await listStandorte(c);
    return {
      gruppen: gruppen.map((g) => ({
        id: g.id,
        gruppe: g.gruppe,
        rolle: rolleText(g, a.zugriff.bereiche, standorte),
      })),
      rollen: GRUPPEN_ROLLEN.map((r) => ({ wert: r, name: ROLLEN_NAMEN[r] })),
      bereiche: a.zugriff.bereiche.map((b) => ({ id: b.id, name: b.name })),
      standorte,
      ssoAktiv: settings().oidc !== null,
      verwaltungGruppe: settings().oidc?.verwaltungGruppe ?? null,
      claim: settings().oidc?.groupsClaim ?? 'groups',
    };
  });
};

const schema = z.object({
  gruppe: z.string().trim().min(1, 'Gib die Gruppe ein.').max(200, 'Die Gruppe ist zu lang.'),
  rolle: z.enum(GRUPPEN_ROLLEN, 'Wähle eine Rolle.'),
  bereich: z.string().optional(),
  standort: z.string().optional(),
});

export const actions: Actions = {
  hinzufuegen: async (event) => {
    const a = requireRight(event.locals, 'verwaltung');
    const raw = Object.fromEntries(await event.request.formData());
    const parsed = schema.safeParse(raw);
    const werte = { gruppe: String(raw.gruppe ?? '') };
    if (!parsed.success) {
      const issue = parsed.error.issues[0];
      return fail(400, {
        werte,
        feld: String(issue?.path[0] ?? ''),
        fehler: issue?.message ?? 'Eingabe prüfen.',
      });
    }
    const { rolle } = parsed.data;
    let bereichId: string | null = null;
    let standortId: string | null = null;
    if (rolle === 'bildschirme_pflegen') {
      standortId = parsed.data.standort ?? '';
      if (!z.uuid().safeParse(standortId).success) {
        return fail(400, { werte, feld: 'standort', fehler: 'Wähle einen Standort.' });
      }
    } else if (rolle !== 'verwaltung') {
      bereichId = parsed.data.bereich ?? '';
      if (!a.zugriff.bereiche.some((b) => b.id === bereichId)) {
        return fail(400, { werte, feld: 'bereich', fehler: 'Wähle einen Bereich.' });
      }
    }
    try {
      await mitKontext(a, async (c) => {
        await addGruppe(
          c,
          { gruppe: parsed.data.gruppe, rolle, bereichId, standortId },
          handelnd(a),
          clientIp(event),
        );
        await resyncSsoRollen(
          c,
          settings().oidc?.verwaltungGruppe ?? null,
          handelnd(a),
          clientIp(event),
        );
      });
    } catch (err) {
      if (err instanceof VerwaltungsFehler)
        return fail(400, { werte, feld: 'gruppe', fehler: err.message });
      throw err;
    }
    return { toast: 'Zuordnung gespeichert.' };
  },

  entfernen: async (event) => {
    const a = requireRight(event.locals, 'verwaltung');
    const id = String((await event.request.formData()).get('zuordnung') ?? '');
    if (!z.uuid().safeParse(id).success)
      return fail(400, { fehler: 'Diese Zuordnung gibt es nicht.' });
    try {
      await mitKontext(a, async (c) => {
        await removeGruppe(c, id, handelnd(a), clientIp(event));
        await resyncSsoRollen(
          c,
          settings().oidc?.verwaltungGruppe ?? null,
          handelnd(a),
          clientIp(event),
        );
      });
    } catch (err) {
      if (err instanceof VerwaltungsFehler) return fail(400, { fehler: err.message });
      throw err;
    }
    return { toast: 'Zuordnung entfernt.' };
  },
};
