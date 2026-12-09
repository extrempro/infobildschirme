import { fail, redirect } from '@sveltejs/kit';
import { MONTAGE_WERTE } from '#lib/montage.ts';
import { z } from 'zod';
import { listGruppenMitAnzahl, listStandorteMitAnzahl } from '#lib/server/bildschirme.ts';
import { serverCa } from '#lib/server/ca/instance.ts';
import { handelnd, mitKontext, requireRight } from '#lib/server/guard.ts';
import {
  confirmPairing,
  findWaiting,
  KopplungsFehler,
  normaliseCode,
} from '#lib/server/kopplung.ts';
import { RateLimiter } from '#lib/server/ratelimit.ts';
import { clientIp } from '#lib/server/request.ts';
import { settings } from '#lib/server/settings.ts';
import type { Actions, PageServerLoad } from './$types';

/** Code entry per person: limited, so codes cannot be tried out (spec 6.1). */
const codeLimit = new RateLimiter(20, 15 * 60_000);

export const load: PageServerLoad = async ({ locals }) => {
  const a = requireRight(locals, 'verwaltung');
  return mitKontext(a, async (c) => {
    const gruppen = await listGruppenMitAnzahl(c);
    const standorte = await listStandorteMitAnzahl(c);
    return {
      eingerichtet: settings().ca !== null,
      gruppen: gruppen.map((g) => ({
        id: g.id,
        name: g.name,
        bereich: a.zugriff.bereiche.find((b) => b.id === g.bereich_id)?.name ?? '',
      })),
      standorte: standorte.map((s) => ({ id: s.id, name: s.name })),
    };
  });
};

const koppelnSchema = z.object({
  kopplung: z.uuid(),
  name: z.string().trim().min(1, 'Gib einen Namen ein.').max(80, 'Der Name ist zu lang.'),
  standort: z.uuid('Wähle einen Standort.'),
  gruppe: z.uuid('Wähle eine Gruppe.'),
  montage: z.enum(MONTAGE_WERTE, 'Wähle, wie das Display hängt.'),
});

export const actions: Actions = {
  suchen: async (event) => {
    const a = requireRight(event.locals, 'verwaltung');
    const code = normaliseCode((await event.request.formData()).get('code'));
    if (!codeLimit.hit(a.sitzung.benutzer.id)) {
      return fail(429, { code, fehler: 'Zu viele Versuche. Warte bitte einige Minuten.' });
    }
    const k = await mitKontext(a, (c) => findWaiting(c, code, settings().settingsKey));
    if (!k) {
      return fail(404, {
        code,
        fehler:
          'Zu diesem Code wartet kein Gerät. Prüfe den Code auf dem Display; er gilt 15 Minuten.',
      });
    }
    return {
      code,
      geraet: {
        kopplung: k.id,
        kennung: `${k.geraetekennung.slice(0, 12)}…`,
        netz: k.netz,
        angefragt: k.erstellt_am,
        laeuftAb: k.laeuft_ab,
      },
    };
  },

  koppeln: async (event) => {
    const a = requireRight(event.locals, 'verwaltung');
    const caSettings = settings().ca;
    if (!caSettings)
      return fail(503, { fehler: 'Koppeln ist noch nicht eingerichtet (CA fehlt).' });
    const raw = Object.fromEntries(await event.request.formData());
    const parsed = koppelnSchema.safeParse(raw);
    if (!parsed.success) {
      const issue = parsed.error.issues[0];
      return fail(400, {
        fehler: issue?.message ?? 'Eingabe prüfen.',
        feld: String(issue?.path[0] ?? ''),
      });
    }
    const ca = await serverCa();
    let id: string;
    try {
      const r = await mitKontext(a, (c) =>
        confirmPairing(
          c,
          {
            kopplungId: parsed.data.kopplung,
            name: parsed.data.name,
            standortId: parsed.data.standort,
            gruppeId: parsed.data.gruppe,
            montage: parsed.data.montage,
          },
          ca,
          caSettings.intermediateCertPem,
          handelnd(a),
          clientIp(event),
        ),
      );
      id = r.bildschirmId;
    } catch (err) {
      if (err instanceof KopplungsFehler) return fail(400, { fehler: err.message });
      throw err;
    }
    redirect(303, `/bildschirme/${id}?gekoppelt=1`);
  },
};
