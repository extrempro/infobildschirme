import { fail, redirect } from '@sveltejs/kit';
import { z } from 'zod';
import { writeAudit } from '#lib/server/audit.ts';
import { sendBefehl } from '#lib/server/bildschirme.ts';
import {
  geraetName,
  kennzahlen,
  listFlotte,
  SAMMEL_BEFEHLE,
  sammelZiele,
  type FlotteZeile,
} from '#lib/server/flotte.ts';
import { SPEICHER_GRENZE_PROZENT, TEMPERATUR_GRENZE_C } from '#lib/server/bildschirm-status.ts';
import { handelnd, mitKontext, requireRight } from '#lib/server/guard.ts';
import { clientIp } from '#lib/server/request.ts';
import type { Actions, PageServerLoad } from './$types';

const auswahlSchema = z.union([
  z.enum(['alle', 'hinweise']),
  z.string().regex(/^gruppe:[0-9a-f-]{36}$/),
  // chosen rows
  z.string().regex(/^ids:[0-9a-f-]{36}(,[0-9a-f-]{36}){0,499}$/),
]);

const FILTER = ['alle', 'offline', 'hinweise', 'update'] as const;
type Filter = (typeof FILTER)[number];
const passt: Record<Filter, (z: FlotteZeile) => boolean> = {
  alle: () => true,
  offline: (z) => z.status === 'offline' || z.status === 'nie_verbunden',
  hinweise: (z) => z.hinweise.length > 0,
  update: (z) => z.updateJetzt !== null,
};

/** Most urgent first: offline, then other hints (at most 5 on the page). */
function aufmerksamkeit(alle: readonly FlotteZeile[]) {
  const rang = (z: FlotteZeile) => (passt.offline(z) ? 0 : 1);
  return alle
    .filter((z) => z.hinweise.length > 0)
    .sort((a, b) => rang(a) - rang(b) || a.kuerzel.localeCompare(b.kuerzel))
    .map((z) => ({
      id: z.id,
      name: z.name,
      kuerzel: z.kuerzel,
      offline: passt.offline(z),
      hinweise: z.hinweise,
      letzteMeldung: z.letzteMeldung,
    }));
}

function gruppenAus(alle: readonly FlotteZeile[]) {
  const map = new Map<string, string>();
  for (const z of alle) if (z.gruppe) map.set(z.gruppeId, z.gruppe);
  return [...map.entries()]
    .map(([id, name]) => ({ id, name }))
    .sort((a, b) => a.name.localeCompare(b.name, 'de'));
}

// Flotte & Diagnose (spec 6.4): technical state of all players, only for the IT.
export const load: PageServerLoad = async ({ locals, url }) => {
  const a = requireRight(locals, 'verwaltung');
  const alle = await mitKontext(a, (c) => listFlotte(c));
  const f = url.searchParams.get('filter');
  const filter: Filter = (FILTER as readonly string[]).includes(f ?? '') ? (f as Filter) : 'alle';
  const standorte = [...new Set(alle.map((z) => z.standort))].sort((x, y) =>
    x.localeCompare(y, 'de'),
  );
  const s = url.searchParams.get('standort');
  const standort = s && standorte.includes(s) ? s : null;
  // Device type (0.107.0): all players of one model at a glance.
  const geraete = [
    ...new Set(alle.map((z) => geraetName(z.geraet)).filter((x): x is string => !!x)),
  ].sort((x, y) => x.localeCompare(y, 'de'));
  const gp = url.searchParams.get('geraet');
  const geraet = gp && geraete.includes(gp) ? gp : null;
  const imStandort = alle.filter(
    (z) => (!standort || z.standort === standort) && (!geraet || geraetName(z.geraet) === geraet),
  );
  // Bulk action, step 2: confirm with the number of players (spec 6.3).
  const ids = url.searchParams.getAll('id');
  const auswahl = auswahlSchema.safeParse(
    ids.length > 0 ? `ids:${ids.join(',')}` : url.searchParams.get('sammel'),
  );
  const aktion = z.enum(SAMMEL_BEFEHLE).safeParse(url.searchParams.get('aktion'));
  const ziele =
    auswahl.success && aktion.success ? sammelZiele(alle, auswahl.data, aktion.data) : null;
  return {
    kennzahlen: kennzahlen(alle),
    filter,
    anzahl: Object.fromEntries(
      FILTER.map((x) => [x, imStandort.filter(passt[x]).length]),
    ) as Record<Filter, number>,
    standorte,
    standort,
    geraete,
    geraet,
    aufmerksamkeit: aufmerksamkeit(alle),
    player: imStandort.filter(passt[filter]),
    gruppen: gruppenAus(alle),
    grenzen: { temperatur: TEMPERATUR_GRENZE_C, speicher: SPEICHER_GRENZE_PROZENT },
    sammel:
      ziele && auswahl.success && aktion.success
        ? {
            auswahl: auswahl.data,
            aktion: aktion.data,
            anzahl: ziele.length,
            namen: ziele.slice(0, 12).map((z) => `${z.name} (${z.kuerzel})`),
          }
        : null,
  };
};

export const actions: Actions = {
  sammel: async (event) => {
    const a = requireRight(event.locals, 'verwaltung');
    const f = await event.request.formData();
    const p = z
      .object({ auswahl: auswahlSchema, aktion: z.enum(SAMMEL_BEFEHLE) })
      .safeParse({ auswahl: f.get('auswahl'), aktion: f.get('aktion') });
    if (!p.success) return fail(400, { fehler: 'Wähle Player und Aktion.' });
    const ip = clientIp(event);
    const anzahl = await mitKontext(a, async (c) => {
      const ziele = sammelZiele(await listFlotte(c), p.data.auswahl, p.data.aktion);
      for (const ziel of ziele) {
        await sendBefehl(
          c,
          { id: ziel.id, bereich_id: ziel.bereichId, name: ziel.name },
          p.data.aktion,
          handelnd(a),
          ip,
        );
      }
      await writeAudit(c, {
        benutzer: handelnd(a),
        modul: 'bildschirme',
        aktion: 'sammelaktion',
        ergebnis: 'ok',
        details: { art: p.data.aktion, auswahl: p.data.auswahl, anzahl: ziele.length },
        ip,
      });
      return ziele.length;
    });
    if (anzahl === 0)
      return fail(400, { fehler: 'Keine Player mit aktivem Gerät in dieser Auswahl.' });
    redirect(303, `/bildschirme/flotte?gesendet=${anzahl}`);
  },
};
