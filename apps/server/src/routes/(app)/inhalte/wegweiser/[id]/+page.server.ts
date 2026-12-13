import { error, fail, redirect } from '@sveltejs/kit';
import { symbolAn, type Wegweiser } from '@infobildschirme/manifest';
import { z } from 'zod';
import { orteAusFormular } from '#lib/server/zeitplan-formular.ts';
import { inhaltsBereiche, nurSchalten } from '#lib/server/auth/rights.ts';
import { handelnd, mitInhaltsKontext, mitSchaltKontext, requireRight } from '#lib/server/guard.ts';
import { InhaltFehler } from '#lib/server/inhalte.ts';
import { SPIELPLAN_TAGE, VORSTELLUNG_OHNE_ENDE_STUNDEN } from '#lib/server/manifest/bauen.ts';
import { wegweiserFuer, wegweiserLaden } from '#lib/server/manifest/wegweiser.ts';
import { clientIp } from '#lib/server/request.ts';
import {
  ABSCHALT_MODI,
  abschaltText,
  addRegel,
  angleichen,
  deleteRegel,
  deleteWegweiser,
  getWegweiser,
  regelSchema,
  regelText,
  schalten,
  setWegweiserAbschaltung,
  SEITE_TEXT,
  SEITEN,
  SYMBOL_TEXT,
  symbolZustand,
  wegweiserKuerzel,
} from '#lib/server/wegweiser.ts';
import { tageAusFormular } from '#lib/tage.ts';
import type { Pool } from 'pg';
import { umzugAktion, umzugDaten } from '#lib/server/umzug-seite.ts';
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
  // From 0.74.0 also the role „Wegweiser schalten“: switching and schedules only.
  const a = requireRight(locals, 'wegweiser');
  const id = wegweiserId(params);
  const d = await mitSchaltKontext(a, async (c) => {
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
    const gruppen = (
      await c.query<{
        name: string;
        aus_ab: string | null;
        an_um: string | null;
        wochenende: boolean;
        verlaengern: boolean;
        spielstaetten: string[];
      }>(
        `SELECT DISTINCT g.name, to_char(g.abschalt_von, 'HH24:MI') AS aus_ab,
                to_char(g.abschalt_bis, 'HH24:MI') AS an_um, g.abschalt_wochenende AS wochenende,
                g.abschalt_verlaengern AS verlaengern, g.abschalt_spielstaetten AS spielstaetten
           FROM bildschirme b JOIN gruppen g ON g.id = b.gruppe_id
          WHERE b.wegweiser_id = $1 AND b.ausgemustert_am IS NULL ORDER BY g.name`,
        [id],
      )
    ).rows;
    return { w, bestand, spielstaetten, gruppen };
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
    // Layout, shutdown time and deleting: editors of the area only (else left out).
    darfBearbeiten: inhaltsBereiche(a.zugriff).includes(w.bereich_id),
    nurSchalten: nurSchalten(a.zugriff),
    umzug: await umzugDaten(a, 'wegweiser', w.id, w.bereich_id),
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
    abschaltung: {
      modus: w.abschalt_modus,
      aus_ab: w.abschalt_von ?? '',
      an_um: w.abschalt_bis ?? '',
      wochenende: w.abschalt_wochenende,
      verlaengern: w.abschalt_verlaengern,
      spielstaetten: w.abschalt_spielstaetten,
    },
    gruppen: d.gruppen.map((g) => ({
      name: g.name,
      text:
        g.aus_ab && g.an_um
          ? abschaltText({ ...g, aus_ab: g.aus_ab, an_um: g.an_um })
          : 'keine Abschaltzeit',
    })),
  };
};

/** Editing (layout, shutdown time, deleting): editors of the area. */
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

/** Switching and schedules (from 0.74.0): editors and the role „Wegweiser schalten“. */
async function schalt<T>(
  event: Parameters<Actions[string]>[0],
  fn: Parameters<typeof mitSchaltKontext<T>>[1],
) {
  const a = requireRight(event.locals, 'wegweiser');
  try {
    return { ok: true as const, wert: await mitSchaltKontext(a, fn) };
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
    const a = requireRight(event.locals, 'wegweiser');
    const r = await schalt(event, (c) =>
      schalten(c, id, symbol.data, wert.data, b || null, handelnd(a), clientIp(event)),
    );
    if (!r.ok) return fail(400, { fehler: r.fehler });
    return { toast: `${r.wert}.` };
  },

  angleichen: async (event) => {
    const id = wegweiserId(event.params);
    const b = uuid.safeParse((await event.request.formData()).get('bildschirm'));
    if (!b.success) return fail(400, { fehler: 'Wähle einen Bildschirm.' });
    const a = requireRight(event.locals, 'wegweiser');
    const r = await schalt(event, (c) => angleichen(c, id, b.data, handelnd(a), clientIp(event)));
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
    const a = requireRight(event.locals, 'wegweiser');
    const r = await schalt(event, (c) =>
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
    const a = requireRight(event.locals, 'wegweiser');
    const r = await schalt(event, (c) =>
      deleteRegel(c, id, regel.data, handelnd(a), clientIp(event)),
    );
    if (!r.ok) return fail(400, { fehler: r.fehler });
    return { toast: 'Zeitplan entfernt.' };
  },

  abschaltzeit: async (event) => {
    const id = wegweiserId(event.params);
    const form = await event.request.formData();
    const werte = {
      modus: String(form.get('modus') ?? ''),
      aus_ab: String(form.get('aus_ab') ?? ''),
      an_um: String(form.get('an_um') ?? ''),
      wochenende: form.get('wochenende') === 'on',
      verlaengern: form.get('verlaengern') === 'on',
      spielstaetten: orteAusFormular(form, 'abschalt_spielstaette'),
    };
    const modus = z.enum(ABSCHALT_MODI).safeParse(werte.modus);
    if (!modus.success) {
      return fail(400, {
        form: 'abschaltzeit',
        abWerte: werte,
        feld: 'modus',
        fehler: 'Wähle, wann die Bildschirme aus sind.',
      });
    }
    const uhr = /^([01]\d|2[0-3]):[0-5]\d$/;
    if (modus.data === 'eigen') {
      for (const f of ['aus_ab', 'an_um'] as const) {
        if (!uhr.test(werte[f])) {
          return fail(400, {
            form: 'abschaltzeit',
            abWerte: werte,
            feld: f,
            fehler: 'Gib die Zeit als HH:MM an, z. B. 23:00.',
          });
        }
      }
      if (werte.verlaengern && werte.spielstaetten.length === 0) {
        return fail(400, {
          form: 'abschaltzeit',
          abWerte: werte,
          feld: 'abschalt_spielstaette',
          fehler: 'Wähle für „Bei Vorstellungen an“ mindestens eine Spielstätte.',
        });
      }
    }
    const a = requireRight(event.locals, 'inhalte');
    const r = await mit(event, (c) =>
      setWegweiserAbschaltung(
        c,
        id,
        modus.data === 'eigen'
          ? {
              modus: 'eigen',
              aus_ab: werte.aus_ab,
              an_um: werte.an_um,
              wochenende: werte.wochenende,
              verlaengern: werte.verlaengern,
              spielstaetten: werte.spielstaetten,
            }
          : { modus: modus.data },
        handelnd(a),
        clientIp(event),
      ),
    );
    if (!r.ok)
      return fail(400, { form: 'abschaltzeit', abWerte: werte, feld: 'an_um', fehler: r.fehler });
    return {
      toast:
        modus.data === 'keine'
          ? 'Gespeichert. Die Bildschirme dieses Wegweisers sind immer an.'
          : modus.data === 'eigen'
            ? 'Abschaltzeit gespeichert.'
            : 'Gespeichert. Es gilt wieder die Abschaltzeit der Gruppe.',
    };
  },

  loeschen: async (event) => {
    const id = wegweiserId(event.params);
    const a = requireRight(event.locals, 'inhalte');
    const r = await mit(event, (c) => deleteWegweiser(c, id, handelnd(a), clientIp(event)));
    if (!r.ok) return fail(400, { fehler: r.fehler });
    redirect(303, '/inhalte/wegweiser?geloescht=1');
  },
  // In anderen Bereich (from 0.75.0, IT only)
  bereichKopieren: (event) =>
    umzugAktion(event, 'wegweiser', wegweiserId(event.params), 'kopieren'),
  bereichVerschieben: (event) =>
    umzugAktion(event, 'wegweiser', wegweiserId(event.params), 'verschieben'),
};
