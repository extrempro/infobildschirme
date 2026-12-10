import { fail } from '@sveltejs/kit';
import { handelnd, mitKontext, requireRight } from '#lib/server/guard.ts';
import {
  aktionText,
  aufbewahrung,
  aufbewahrungSetzen,
  detailsText,
  filterAus,
  JE_SEITE,
  module,
  ProtokollFehler,
  suchen,
} from '#lib/server/protokoll.ts';
import { clientIp } from '#lib/server/request.ts';
import type { Actions, PageServerLoad } from './$types';

// Verwaltung › Protokoll (spec 12.1): only the IT; RLS decides what is visible.
export const load: PageServerLoad = async ({ locals, url }) => {
  const a = requireRight(locals, 'verwaltung');
  const filter = filterAus(url.searchParams);
  const seite = Math.max(1, Math.min(100_000, Number(url.searchParams.get('seite')) || 1));
  return mitKontext(a, async (c) => {
    const { eintraege, anzahl } = await suchen(c, filter, seite);
    return {
      filter,
      seite,
      seiten: Math.max(1, Math.ceil(anzahl / JE_SEITE)),
      anzahl,
      module: await module(c),
      bereiche: a.zugriff.bereiche.map((b) => ({ id: b.id, name: b.name })),
      aufbewahrung: await aufbewahrung(c),
      eintraege: eintraege.map((e) => ({
        id: e.id,
        zeit: e.zeit,
        person: e.anzeigename,
        bereich: e.bereich,
        aktion: aktionText(e.modul, e.aktion),
        objekt: e.objekt,
        ergebnis: e.ergebnis,
        details: detailsText(e.details),
        ip: e.ip_gekuerzt,
      })),
      exportQuery: ohneSeite(url.searchParams),
    };
  });
};

/** The filter part of the query, without the page. */
function ohneSeite(q: URLSearchParams): string {
  const p = new URLSearchParams(q);
  p.delete('seite');
  return p.toString();
}

export const actions: Actions = {
  aufbewahrung: async (event) => {
    const a = requireRight(event.locals, 'verwaltung');
    const tage = Number((await event.request.formData()).get('tage'));
    try {
      await mitKontext(a, (c) => aufbewahrungSetzen(c, tage, handelnd(a), clientIp(event)));
    } catch (err) {
      if (err instanceof ProtokollFehler) return fail(400, { fehler: err.message });
      throw err;
    }
    return { toast: 'Aufbewahrung gespeichert. Der stündliche Auftrag löscht ältere Einträge.' };
  },
};
