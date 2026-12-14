import { error, fail } from '@sveltejs/kit';
import {
  istDatum,
  istUhrzeit,
  nachDatum,
  ortsMitternacht,
  ortszeit,
  tagesVerlauf,
} from '@infobildschirme/schedule';
import { z } from 'zod';
import { handelnd, mitInhaltsKontext, requireRight } from '#lib/server/guard.ts';
import {
  createEintrag,
  deleteEintrag,
  InhaltFehler,
  listPlaylists,
  setAbschaltzeit,
  updateEintrag,
  type NeuerEintrag,
} from '#lib/server/inhalte.ts';
import { clientIp } from '#lib/server/request.ts';
import {
  WiedergabeFehler,
  wiedergabeLaden,
  wiedergabeSetzen,
} from '#lib/server/gruppe-wiedergabe.ts';
import { spielstaetten } from '#lib/server/spielplan/lesen.ts';
import { gruppeHinweiseSetzen } from '#lib/server/hinweise.ts';
import { playerWebPfad } from '#lib/server/vorschau.ts';
import {
  abschaltPruefen,
  alsZeile,
  eintragPruefen,
  eintragWerte,
  werteAusEintrag,
  type EintragWerte,
} from '#lib/server/zeitplan-formular.ts';
import {
  EBENE_TEXT,
  ENTWURF_ID,
  fenster,
  gruppenPlan,
  mitEntwurf,
  pruefen,
  woche,
  wochenStart,
  WOCHEN_VORAUS,
  ZEITZONE,
  zeitreise,
  zeitpunkt,
} from '#lib/server/zeitplan-ansicht.ts';
import type { Actions, PageServerLoad } from './$types';

// A group's schedule (spec 9.1): the week as the main area, entries and
// shutdown time beside it. Adding or changing an entry opens a panel above the week; its
// fields are in the address, so the week shows the result dashed before saving.
export const load: PageServerLoad = async ({ locals, params, url }) => {
  const a = requireRight(locals, 'inhalte');
  if (!z.uuid().safeParse(params.id).success) error(404, 'Diese Gruppe gibt es nicht.');
  const q = url.searchParams;
  const { heute, ende } = fenster();
  const erste = wochenStart(heute);
  const letzte = nachDatum(erste, (WOCHEN_VORAUS - 1) * 7);
  const gewuenscht = q.get('woche');
  const montag =
    gewuenscht && istDatum(gewuenscht)
      ? [erste, wochenStart(gewuenscht), letzte].sort()[1]!
      : erste;

  const jetzt = ortszeit(new Date(), ZEITZONE);
  const jetztZeit = `${String(Math.floor(jetzt.minute / 60)).padStart(2, '0')}:${String(jetzt.minute % 60).padStart(2, '0')}`;
  const jetztMinute = Math.floor(
    (Date.now() - ortsMitternacht(heute, ZEITZONE).getTime()) / 60_000,
  );
  const rDatum = q.get('datum_reise');
  const rZeit = q.get('uhrzeit');
  const reiseDatum =
    rDatum && istDatum(rDatum) && rDatum >= heute && rDatum <= ende ? rDatum : null;
  const reiseZeit = rZeit && istUhrzeit(rZeit) ? rZeit : null;
  const reiseFehler =
    (rDatum !== null && reiseDatum === null) || (rZeit !== null && reiseZeit === null)
      ? `Wähle ein Datum von heute bis in ${WOCHEN_VORAUS} Wochen und eine Uhrzeit.`
      : null;

  const { gp, playlists, orte, wiedergabe, hinweise } = await mitInhaltsKontext(a, async (c) => ({
    gp: await gruppenPlan(c, params.id, heute, ende),
    playlists: await listPlaylists(c),
    orte: await spielstaetten(c),
    wiedergabe: await wiedergabeLaden(c, params.id),
    hinweise: (
      await c.query<{ erlaubt: boolean; funktion: boolean; laufen: number }>(
        `SELECT g.hinweise AS erlaubt, 'hinweise' = ANY (b.funktionen) AS funktion,
                (SELECT count(*)::int FROM hinweis_gruppen hg JOIN hinweise h ON h.id = hg.hinweis_id
                  WHERE hg.gruppe_id = g.id AND h.ab <= now() AND h.bis > now()) AS laufen
           FROM gruppen g JOIN bereiche b ON b.id = g.bereich_id WHERE g.id = $1`,
        [params.id],
      )
    ).rows[0],
  }));
  if (!gp) error(404, 'Diese Gruppe gibt es nicht.');
  const eigene = playlists
    .filter((p) => p.bereich_id === gp.gruppe.bereich_id)
    .map((p) => ({ id: p.id, name: p.name }));

  // Panel: „neu“ or „bearbeiten=<id>“; its fields come from the address (preview).
  const bearbeitenId = q.get('bearbeiten');
  const bearbeiten = gp.eintraege.find((e) => e.id === bearbeitenId) ?? null;
  const offen = bearbeiten ? 'bearbeiten' : q.get('neu') === '1' ? 'neu' : null;
  const vorschau = q.has('art');
  let werte: EintragWerte | null = null;
  let entwurfId: string | null = null;
  let plan = gp;
  if (offen) {
    werte = vorschau
      ? eintragWerte(q)
      : bearbeiten
        ? werteAusEintrag(bearbeiten)
        : {
            art: 'fest',
            playlist: eigene.some((p) => p.id === q.get('playlist'))
              ? q.get('playlist')!
              : (eigene[0]?.id ?? ''),
            tage_wahl: 'taeglich',
            tage: [],
            von: '07:00',
            bis: '22:00',
            datum: heute,
            spielstaetten: [],
          };
    if (vorschau) {
      const g = eintragPruefen(q);
      const p = eigene.find((x) => x.id === werte!.playlist);
      if (g.ok && p) {
        entwurfId = bearbeiten?.id ?? ENTWURF_ID;
        plan = mitEntwurf(gp, alsZeile(entwurfId, gp.gruppe.id, p.name, g.eintrag));
      }
    }
  }

  const tage = [];
  for (let d = heute; d <= ende; d = nachDatum(d)) tage.push(tagesVerlauf(gp.plan, d));
  const fGewuenscht = q.get('format');
  const format =
    fGewuenscht === 'quer' || fGewuenscht === 'hoch'
      ? fGewuenscht
      : (gp.bildschirme[0]?.ausrichtung ?? 'quer');
  const reiseOffen = rDatum !== null || rZeit !== null || q.get('reise') === '1';

  return {
    gruppe: gp.gruppe,
    bildschirme: gp.bildschirme,
    abschaltzeit: gp.plan.abschaltzeit,
    wiedergabe: wiedergabe ?? { versetzt: false, bildschirme: [], einzeln: [] },
    hinweisFreigabe: hinweise?.funktion
      ? { erlaubt: hinweise.erlaubt, laufen: hinweise.laufen }
      : null,
    eintraege: gp.eintraege.filter((e) => e.art !== 'sonder' || (e.datum ?? '') >= heute),
    playlists: eigene,
    montag,
    vorher: montag > erste ? nachDatum(montag, -7) : null,
    nachher: montag < letzte ? nachDatum(montag, 7) : null,
    heute,
    ende,
    jetztMinute,
    woche: woche(plan, montag, entwurfId),
    hinweise: pruefen(gp, tage),
    ebenen: EBENE_TEXT,
    panel: offen
      ? {
          art: offen,
          id: bearbeiten?.id ?? null,
          name: bearbeiten?.playlist ?? null,
          werte: werte!,
        }
      : null,
    entwurf: entwurfId !== null,
    // Venues to choose for „Bei Vorstellung“ and the shutdown time: upcoming ones and those
    // already chosen.
    orte: [
      ...new Set([
        ...orte,
        ...gp.eintraege.flatMap((e) => e.spielstaetten),
        ...(gp.plan.abschaltzeit?.spielstaetten ?? []),
      ]),
    ].sort((x, y) => x.localeCompare(y, 'de')),
    vorschau: playerWebPfad() !== null,
    reise: {
      offen: reiseOffen,
      datum: reiseDatum ?? heute,
      uhrzeit: reiseZeit ?? jetztZeit,
      format,
      zeitpunkt: zeitpunkt(reiseDatum ?? heute, reiseZeit ?? jetztZeit).toISOString(),
      ergebnis:
        reiseDatum && reiseZeit
          ? zeitreise(gp, reiseDatum, reiseZeit)
          : zeitreise(gp, heute, jetztZeit),
      fehler: reiseFehler,
    },
  };
};

function eintragFehler(err: unknown, werte: EintragWerte) {
  if (err instanceof InhaltFehler) {
    const feld = /Datum/.test(err.message)
      ? 'datum'
      : /Spielstätte/.test(err.message)
        ? 'spielstaette'
        : 'von';
    return fail(400, { form: 'eintrag', werte, feld, fehler: err.message });
  }
  throw err;
}

export const actions: Actions = {
  eintrag: async (event) => {
    const a = requireRight(event.locals, 'inhalte');
    const f = await event.request.formData();
    const werte = eintragWerte(f);
    const g = eintragPruefen(f);
    if (!g.ok) return fail(400, { form: 'eintrag', werte, feld: g.feld, fehler: g.fehler });
    try {
      const r = await mitInhaltsKontext(a, (c) =>
        createEintrag(
          c,
          { ...g.eintrag, gruppeId: event.params.id } as NeuerEintrag,
          handelnd(a),
          clientIp(event),
        ),
      );
      return { toast: r.warnung ? `Eintrag angelegt. ${r.warnung}` : 'Eintrag angelegt.' };
    } catch (err) {
      return eintragFehler(err, werte);
    }
  },

  bearbeiten: async (event) => {
    const a = requireRight(event.locals, 'inhalte');
    const f = await event.request.formData();
    const id = String(f.get('eintrag') ?? '');
    const werte = eintragWerte(f);
    if (!z.uuid().safeParse(id).success) {
      return fail(400, {
        form: 'eintrag',
        werte,
        feld: '',
        fehler: 'Diesen Eintrag gibt es nicht.',
      });
    }
    const g = eintragPruefen(f);
    if (!g.ok) return fail(400, { form: 'eintrag', werte, feld: g.feld, fehler: g.fehler });
    try {
      const r = await mitInhaltsKontext(a, (c) =>
        updateEintrag(c, id, g.eintrag, handelnd(a), clientIp(event)),
      );
      return { toast: r.warnung ? `Eintrag gespeichert. ${r.warnung}` : 'Eintrag gespeichert.' };
    } catch (err) {
      return eintragFehler(err, werte);
    }
  },

  beenden: async (event) => {
    const a = requireRight(event.locals, 'inhalte');
    const id = String((await event.request.formData()).get('eintrag') ?? '');
    if (!z.uuid().safeParse(id).success)
      return fail(400, { form: 'liste', fehler: 'Diesen Eintrag gibt es nicht.' });
    try {
      await mitInhaltsKontext(a, (c) => deleteEintrag(c, id, handelnd(a), clientIp(event)));
    } catch (err) {
      if (err instanceof InhaltFehler) return fail(400, { form: 'liste', fehler: err.message });
      throw err;
    }
    return { toast: 'Eintrag beendet.' };
  },

  abschaltzeit: async (event) => {
    const a = requireRight(event.locals, 'inhalte');
    const r = abschaltPruefen(await event.request.formData());
    if (!r.ok) return fail(400, { form: 'abschaltzeit', feld: r.feld, fehler: r.fehler });
    try {
      await mitInhaltsKontext(a, (c) =>
        setAbschaltzeit(c, event.params.id, r.abschaltzeit, handelnd(a), clientIp(event)),
      );
    } catch (err) {
      if (err instanceof InhaltFehler) {
        return fail(400, { form: 'abschaltzeit', feld: 'aus_ab', fehler: err.message });
      }
      throw err;
    }
    return { toast: r.abschaltzeit ? 'Abschaltzeit gespeichert.' : 'Abschaltzeit entfernt.' };
  },

  hinweise: async (event) => {
    const a = requireRight(event.locals, 'inhalte');
    const an = (await event.request.formData()).get('erlaubt') === 'on';
    try {
      await mitInhaltsKontext(a, (c) =>
        gruppeHinweiseSetzen(c, event.params.id, an, handelnd(a), clientIp(event)),
      );
    } catch (err) {
      if (err instanceof InhaltFehler) return fail(400, { form: 'hinweise', fehler: err.message });
      throw err;
    }
    return {
      toast: an
        ? 'Das Personal darf hier Hinweise zeigen.'
        : 'Hinweise nur noch durch die Redaktion.',
    };
  },

  wiedergabe: async (event) => {
    const a = requireRight(event.locals, 'inhalte');
    const fd = await event.request.formData();
    const versetzt = fd.get('art') === 'versetzt';
    const reihenfolge = fd.getAll('bildschirm').map(String);
    if (reihenfolge.length > 200 || !reihenfolge.every((id) => z.uuid().safeParse(id).success)) {
      return fail(400, { form: 'wiedergabe', fehler: 'Die Reihenfolge ist ungültig.' });
    }
    try {
      await mitInhaltsKontext(a, (c) =>
        wiedergabeSetzen(c, event.params.id, versetzt, reihenfolge, handelnd(a), clientIp(event)),
      );
    } catch (err) {
      if (err instanceof WiedergabeFehler) {
        return fail(400, { form: 'wiedergabe', fehler: err.message });
      }
      throw err;
    }
    return { toast: 'Wiedergabe gespeichert.' };
  },
};
