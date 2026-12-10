import { fail, redirect } from '@sveltejs/kit';
import { z } from 'zod';
import { writeAudit } from '#lib/server/audit.ts';
import { sendBefehl } from '#lib/server/bildschirme.ts';
import {
  kennzahlen,
  listFlotte,
  SAMMEL_BEFEHLE,
  sammelZiele,
  type FlotteZeile,
} from '#lib/server/flotte.ts';
import { handelnd, mitKontext, requireRight } from '#lib/server/guard.ts';
import { clientIp } from '#lib/server/request.ts';
import type { Actions, PageServerLoad } from './$types';

const auswahlSchema = z.union([
  z.enum(['alle', 'hinweise']),
  z.string().regex(/^gruppe:[0-9a-f-]{36}$/),
]);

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
  const nurHinweise = url.searchParams.get('filter') === 'hinweise';
  // Bulk action, step 2: confirm with the number of players (spec 6.3).
  const auswahl = auswahlSchema.safeParse(url.searchParams.get('sammel'));
  const aktion = z.enum(SAMMEL_BEFEHLE).safeParse(url.searchParams.get('aktion'));
  const ziele =
    auswahl.success && aktion.success ? sammelZiele(alle, auswahl.data, aktion.data) : null;
  return {
    kennzahlen: kennzahlen(alle),
    nurHinweise,
    player: nurHinweise ? alle.filter((z) => z.hinweise.length > 0) : alle,
    gruppen: gruppenAus(alle),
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
