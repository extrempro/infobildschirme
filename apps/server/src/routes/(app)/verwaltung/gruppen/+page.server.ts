import { fail } from '@sveltejs/kit';
import { sha256 } from '#lib/server/auth/crypto.ts';
import {
  GraphAbgelaufen,
  graphToken,
  graphVergessen,
  gruppenSuchen,
  suchText,
  type EntraGruppe,
} from '#lib/server/auth/graph.ts';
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

const ENTRA_MELDUNG: Record<string, string> = {
  verbunden: 'Gruppensuche verbunden – sie gilt bis zu einer Stunde.',
  fehler: 'Die Verbindung zur Gruppensuche hat nicht geklappt. Versuch es noch einmal.',
  anderes_konto:
    'Beim Identity Provider war ein anderes Konto angemeldet. Melde dich dort mit deinem eigenen Konto an.',
  nur_sso: 'Die Gruppensuche geht nur mit Anmeldung per Firmenkonto.',
  zu_viele: 'Zu viele Versuche. Warte kurz und versuch es noch einmal.',
};

/** Group search (from 0.78.0): only with the setting, a delegated token, and SSO login. */
async function entraSuche(
  locals: App.Locals,
  url: URL,
): Promise<{
  aktiv: boolean;
  verbunden: boolean;
  q: string;
  treffer: EntraGruppe[] | null;
  fehler: string | null;
}> {
  const basis = settings().oidc?.gruppensuche ?? null;
  const q = (url.searchParams.get('q') ?? '').slice(0, 200);
  if (!basis || !locals.sitzungsToken || locals.ansicht) {
    return { aktiv: !!basis, verbunden: false, q, treffer: null, fehler: null };
  }
  const schluessel = sha256(locals.sitzungsToken).toString('hex');
  const token = graphToken(schluessel);
  if (!token) return { aktiv: true, verbunden: false, q, treffer: null, fehler: null };
  if (!url.searchParams.has('q')) {
    return { aktiv: true, verbunden: true, q, treffer: null, fehler: null };
  }
  const text = suchText(q);
  if (!text) {
    return {
      aktiv: true,
      verbunden: true,
      q,
      treffer: null,
      fehler: 'Gib mindestens 2 Zeichen ein.',
    };
  }
  try {
    return {
      aktiv: true,
      verbunden: true,
      q,
      treffer: await gruppenSuchen(basis, token, text),
      fehler: null,
    };
  } catch (err) {
    if (err instanceof GraphAbgelaufen) {
      graphVergessen(schluessel);
      return {
        aktiv: true,
        verbunden: false,
        q,
        treffer: null,
        fehler: 'Die Verbindung ist abgelaufen. Verbinde dich neu.',
      };
    }
    console.error('Gruppensuche fehlgeschlagen:', err instanceof Error ? err.message : err);
    return {
      aktiv: true,
      verbunden: true,
      q,
      treffer: null,
      fehler: 'Die Suche hat nicht geklappt. Versuch es noch einmal.',
    };
  }
}

export const load: PageServerLoad = async ({ locals, url }) => {
  const a = requireRight(locals, 'verwaltung');
  const entra = await entraSuche(locals, url);
  const meldung = ENTRA_MELDUNG[url.searchParams.get('entra') ?? ''] ?? null;
  const vorbelegt = url.searchParams.get('gruppe');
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
      entra: {
        ...entra,
        nurSso: a.sitzung.art !== 'sso',
        meldung,
        erfolg: url.searchParams.get('entra') === 'verbunden',
      },
      vorbelegt:
        vorbelegt && vorbelegt.length <= 200
          ? {
              gruppe: vorbelegt,
              name: entra.treffer?.find((g) => g.id === vorbelegt)?.name ?? null,
            }
          : null,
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
