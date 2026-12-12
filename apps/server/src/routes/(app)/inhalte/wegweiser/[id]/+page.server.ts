import { error, fail, redirect } from '@sveltejs/kit';
import { symbolAn, type Wegweiser } from '@infobildschirme/manifest';
import { z } from 'zod';
import { handelnd, mitInhaltsKontext, requireRight } from '#lib/server/guard.ts';
import { InhaltFehler } from '#lib/server/inhalte.ts';
import { SPIELPLAN_TAGE, VORSTELLUNG_OHNE_ENDE_STUNDEN } from '#lib/server/manifest/bauen.ts';
import { wegweiserFuer, wegweiserLaden } from '#lib/server/manifest/wegweiser.ts';
import { clientIp } from '#lib/server/request.ts';
import {
  addRegel,
  angleichen,
  deleteRegel,
  deleteWegweiser,
  getWegweiser,
  regelSchema,
  regelText,
  schalten,
  SEITE_TEXT,
  SEITEN,
  SYMBOL_TEXT,
  symbolZustand,
  wegweiserKuerzel,
} from '#lib/server/wegweiser.ts';
import { tageAusFormular } from '#lib/tage.ts';
import type { Pool } from 'pg';
import type { Actions, PageServerLoad } from './$types';

// Switching page of a wayfinding view (from 0.57.0): symbols per level and side, for all
// screens or one screen („Gilt für“), schedules, differences and the live preview.
const uuid = z.uuid();
const ZEITZONE = 'Europe/Berlin';

function wegweiserId(params: { id: string }): string {
  if (!uuid.safeParse(params.id).success) error(404, 'Diesen Wegweiser gibt es nicht.');
  return params.id;
}

export const load: PageServerLoad = async ({ locals, params, url }) => {
  const a = requireRight(locals, 'inhalte');
  const id = wegweiserId(params);
  const d = await mitInhaltsKontext(a, async (c) => {
    const w = await getWegweiser(c, id);
    if (!w) return null;
    const bestand = await wegweiserLaden(
      c as unknown as Pool,
      [id],
      SPIELPLAN_TAGE,
      VORSTELLUNG_OHNE_ENDE_STUNDEN,
    );
    const spielstaetten = (
      await c.query<{ name: string }>(
        `SELECT DISTINCT spielstaette AS name FROM spielplan_termine
          WHERE spielstaette IS NOT NULL AND beginn > now() - interval '30 days' ORDER BY 1`,
      )
    ).rows.map((r) => r.name);
    return { w, bestand, spielstaetten };
  });
  if (!d) error(404, 'Diesen Wegweiser gibt es nicht.');
  const { w } = d;
  const gewaehlt = url.searchParams.get('bildschirm');
  const bildschirm = w.bildschirme.find((b) => b.id === gewaehlt) ?? null;
  const jetzt = new Date();
  // what a screen shows now: for „alle“ like a screen without differences
  const zeigt = (bid: string | null): Map<string, boolean> => {
    const m: Wegweiser | null = wegweiserFuer(id, bid ?? id, d.bestand, jetzt);
    return new Map(
      (m?.ebenen ?? []).flatMap((e) => e.symbole.map((s) => [s.id, symbolAn(s, jetzt, ZEITZONE)])),
    );
  };
  const jetztAn = zeigt(bildschirm?.id ?? null);
  const eigen = new Map(
    w.abweichungen
      .filter((x) => x.bildschirm_id === bildschirm?.id)
      .map((x) => [x.symbol_id, x.an]),
  );
  return {
    wegweiser: {
      id: w.id,
      kuerzel: wegweiserKuerzel(w.nummer),
      name: w.name,
      bereich: w.bereich,
    },
    bildschirme: w.bildschirme.map((b) => ({
      ...b,
      abweichungen: w.abweichungen.filter((x) => x.bildschirm_id === b.id).length,
    })),
    bildschirm,
    spielstaetten: d.spielstaetten,
    ebenen: w.ebenen.map((e) => ({
      id: e.id,
      titel: e.titel,
      seiten: SEITEN.map((s) => ({
        seite: s,
        text: SEITE_TEXT[s],
        symbole: e.symbole
          .filter((x) => x.seite === s)
          .map((x) => ({
            id: x.id,
            art: x.art,
            text: SYMBOL_TEXT[x.art],
            zustand: symbolZustand(x),
            abweichung: eigen.has(x.id) ? (eigen.get(x.id) ? 'an' : 'aus') : null,
            an: jetztAn.get(x.id) ?? false,
            regeln: x.regeln.map((r) => ({ id: r.id, text: regelText(r) })),
          })),
      })),
    })),
    leer: w.ebenen.every((e) => e.symbole.length === 0),
  };
};

async function mit<T>(
  event: Parameters<Actions[string]>[0],
  fn: Parameters<typeof mitInhaltsKontext<T>>[1],
) {
  const a = requireRight(event.locals, 'inhalte');
  try {
    return { ok: true as const, wert: await mitInhaltsKontext(a, fn) };
  } catch (err) {
    if (err instanceof InhaltFehler) return { ok: false as const, fehler: err.message };
    throw err;
  }
}

export const actions: Actions = {
  schalten: async (event) => {
    const id = wegweiserId(event.params);
    const form = await event.request.formData();
    const symbol = uuid.safeParse(form.get('symbol'));
    const wert = z.enum(['an', 'aus', 'plan']).safeParse(form.get('wert'));
    const b = String(form.get('bildschirm') ?? '');
    if (!symbol.success || !wert.success || (b !== '' && !uuid.safeParse(b).success)) {
      return fail(400, { fehler: 'Unbekannte Schaltung.' });
    }
    const a = requireRight(event.locals, 'inhalte');
    const r = await mit(event, (c) =>
      schalten(c, id, symbol.data, wert.data, b || null, handelnd(a), clientIp(event)),
    );
    if (!r.ok) return fail(400, { fehler: r.fehler });
    return { toast: `${r.wert}.` };
  },

  angleichen: async (event) => {
    const id = wegweiserId(event.params);
    const b = uuid.safeParse((await event.request.formData()).get('bildschirm'));
    if (!b.success) return fail(400, { fehler: 'Wähle einen Bildschirm.' });
    const a = requireRight(event.locals, 'inhalte');
    const r = await mit(event, (c) => angleichen(c, id, b.data, handelnd(a), clientIp(event)));
    if (!r.ok) return fail(400, { fehler: r.fehler });
    return { toast: 'Angeglichen. Der Bildschirm zeigt den Wegweiser wieder wie alle anderen.' };
  },

  regel: async (event) => {
    const id = wegweiserId(event.params);
    const form = await event.request.formData();
    const werte = Object.fromEntries(
      [
        'symbol',
        'art',
        'von',
        'bis',
        'spielstaette',
        'vorlauf_min',
        'nachlauf_min',
        'tage_wahl',
      ].map((k) => [k, String(form.get(k) ?? '')]),
    );
    const symbol = uuid.safeParse(form.get('symbol'));
    if (!symbol.success) {
      return fail(400, { form: 'regel', werte, feld: 'symbol', fehler: 'Wähle ein Symbol.' });
    }
    let roh: Record<string, unknown> = { ...werte };
    if (werte.art === 'zeit') {
      const tage = tageAusFormular(form);
      if ('fehler' in tage)
        return fail(400, { form: 'regel', werte, feld: 'tage', fehler: tage.fehler });
      roh = { ...roh, tage, bis: werte.bis === '00:00' ? '24:00' : werte.bis };
    }
    const g = regelSchema.safeParse(roh);
    if (!g.success) {
      const i = g.error.issues[0]!;
      return fail(400, { form: 'regel', werte, feld: String(i.path[0] ?? ''), fehler: i.message });
    }
    const a = requireRight(event.locals, 'inhalte');
    const r = await mit(event, (c) =>
      addRegel(c, id, symbol.data, g.data, handelnd(a), clientIp(event)),
    );
    if (!r.ok) {
      const feld = /Ende/.test(r.fehler) ? 'bis' : '';
      return fail(400, { form: 'regel', werte, feld, fehler: r.fehler });
    }
    return { toast: 'Zeitplan angelegt. Das Symbol folgt jetzt seinem Zeitplan.' };
  },

  regelLoeschen: async (event) => {
    const id = wegweiserId(event.params);
    const regel = uuid.safeParse((await event.request.formData()).get('regel'));
    if (!regel.success) return fail(400, { fehler: 'Diesen Zeitplan gibt es nicht mehr.' });
    const a = requireRight(event.locals, 'inhalte');
    const r = await mit(event, (c) => deleteRegel(c, id, regel.data, handelnd(a), clientIp(event)));
    if (!r.ok) return fail(400, { fehler: r.fehler });
    return { toast: 'Zeitplan entfernt.' };
  },

  loeschen: async (event) => {
    const id = wegweiserId(event.params);
    const a = requireRight(event.locals, 'inhalte');
    const r = await mit(event, (c) => deleteWegweiser(c, id, handelnd(a), clientIp(event)));
    if (!r.ok) return fail(400, { fehler: r.fehler });
    redirect(303, '/inhalte/wegweiser?geloescht=1');
  },
};
