import { error, fail, redirect } from '@sveltejs/kit';
import { tagesVerlauf } from '@infobildschirme/schedule';
import { z } from 'zod';
import { bildschirmStatus, STATUS_TEXT } from '#lib/server/bildschirm-status.ts';
import {
  BildschirmFehler,
  deleteGruppe,
  GRUPPE_BESCHREIBUNG_MAX,
  GRUPPE_NAME_MAX,
  kuerzel,
  listBildschirme,
  listGruppenMitAnzahl,
  updateGruppe,
} from '#lib/server/bildschirme.ts';
import { abschaltText, minuteHeute, zusaetzlich } from '#lib/server/gruppen-seite.ts';
import { handelnd, mitKontext, requireRight } from '#lib/server/guard.ts';
import { wiedergabeLaden } from '#lib/server/gruppe-wiedergabe.ts';
import { clientIp } from '#lib/server/request.ts';
import { fenster, gruppenPlan, jetztDanach, wochenTag } from '#lib/server/zeitplan-ansicht.ts';
import type { Actions, PageServerLoad } from './$types';

// Page of a group: today's schedule, screens, shutdown time and what else applies
// (exceptions, campaigns, sharing – read-only); rename and description.
function gruppeId(params: { id: string }): string {
  if (!z.uuid().safeParse(params.id).success) error(404, 'Diese Gruppe gibt es nicht.');
  return params.id;
}

export const load: PageServerLoad = async ({ locals, params }) => {
  const a = requireRight(locals, 'verwaltung');
  const id = gruppeId(params);
  const { heute } = fenster();
  const minute = minuteHeute(heute);
  const d = await mitKontext(a, async (c) => {
    const gp = await gruppenPlan(c, id, heute, heute);
    if (!gp) return null;
    const zeile = (await listGruppenMitAnzahl(c)).find((g) => g.id === id);
    return {
      gp,
      beschreibung: zeile?.beschreibung ?? null,
      wiedergabe: await wiedergabeLaden(c, id),
      bildschirme: await listBildschirme(c, id),
      zusaetzlich: await zusaetzlich(c, id, gp.gruppe.bereich_id, heute),
    };
  });
  if (!d) error(404, 'Diese Gruppe gibt es nicht.');
  const t = wochenTag(d.gp, tagesVerlauf(d.gp.plan, heute));
  const jetzt = Date.now();
  const az = d.gp.plan.abschaltzeit;
  return {
    gruppe: {
      id,
      name: d.gp.gruppe.name,
      bereich: d.gp.gruppe.bereich,
      beschreibung: d.beschreibung,
    },
    wiedergabe: d.wiedergabe ?? { versetzt: false, bildschirme: [], einzeln: [] },
    minute,
    laenge: t.laenge,
    balken: t.balken,
    eintraege: d.gp.eintraege.length,
    ...jetztDanach(d.gp, t, minute),
    abschaltzeit: az
      ? {
          text: abschaltText(az),
          aus_ab: az.aus_ab,
          an_um: az.an_um,
          wochenende: az.wochenende,
          verlaengern: az.verlaengern,
          spielstaetten: az.spielstaetten ?? [],
        }
      : null,
    bildschirme: d.bildschirme.map((b) => {
      const st = bildschirmStatus(
        { letzterHeartbeat: b.letzter_heartbeat, messwerte: b.messwerte, gesperrt: b.gesperrt },
        jetzt,
      );
      return {
        id: b.id,
        kuerzel: kuerzel(b.nummer),
        name: b.name,
        standort: b.standort,
        ausrichtung: b.ausrichtung,
        status: st.status,
        statusText: STATUS_TEXT[st.status],
      };
    }),
    zusaetzlich: d.zusaetzlich,
    nameMax: GRUPPE_NAME_MAX,
    beschreibungMax: GRUPPE_BESCHREIBUNG_MAX,
  };
};

const schema = z.object({
  name: z
    .string()
    .trim()
    .min(1, 'Gib einen Namen ein.')
    .max(GRUPPE_NAME_MAX, `Der Name darf höchstens ${GRUPPE_NAME_MAX} Zeichen haben.`),
  beschreibung: z
    .string()
    .trim()
    .max(
      GRUPPE_BESCHREIBUNG_MAX,
      `Die Beschreibung darf höchstens ${GRUPPE_BESCHREIBUNG_MAX} Zeichen haben.`,
    ),
});

export const actions: Actions = {
  speichern: async (event) => {
    const a = requireRight(event.locals, 'verwaltung');
    const id = gruppeId(event.params);
    const raw = Object.fromEntries(await event.request.formData());
    const werte = { name: String(raw.name ?? ''), beschreibung: String(raw.beschreibung ?? '') };
    const parsed = schema.safeParse(werte);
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
        updateGruppe(
          c,
          id,
          { name: parsed.data.name, beschreibung: parsed.data.beschreibung || null },
          handelnd(a),
          clientIp(event),
        ),
      );
    } catch (err) {
      if (err instanceof BildschirmFehler)
        return fail(400, { werte, feld: 'name', fehler: err.message });
      throw err;
    }
    return { toast: 'Gruppe gespeichert.' };
  },

  loeschen: async (event) => {
    const a = requireRight(event.locals, 'verwaltung');
    const id = gruppeId(event.params);
    try {
      await mitKontext(a, (c) => deleteGruppe(c, id, handelnd(a), clientIp(event)));
    } catch (err) {
      if (err instanceof BildschirmFehler) return fail(400, { fehler: err.message });
      throw err;
    }
    redirect(303, '/bildschirme/gruppen?geloescht');
  },
};
