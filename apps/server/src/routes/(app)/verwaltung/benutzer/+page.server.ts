import { fail } from '@sveltejs/kit';
import { z } from 'zod';
import {
  AUFRAEUMEN_TAGE_MAX,
  AUFRAEUMEN_TAGE_MIN,
  aufraeumen,
  aufraeumenSetzen,
  aufraeumKandidaten,
  benutzerLoeschen,
  LoeschFehler,
} from '#lib/server/benutzer-loeschen.ts';
import { rolleText } from '#lib/server/auth/rights.ts';
import { handelnd, mitKontext, requireRight } from '#lib/server/guard.ts';
import { clientIp } from '#lib/server/request.ts';
import { listBenutzer, listStandorte, listZuweisungen } from '#lib/server/verwaltung.ts';
import type { Actions, PageServerLoad } from './$types';

const FILTER = ['alle', 'ohne-rolle', 'lange'] as const;
type Filter = (typeof FILTER)[number];

export const load: PageServerLoad = async ({ locals, url }) => {
  const a = requireRight(locals, 'verwaltung');
  const f = url.searchParams.get('filter');
  const filter: Filter = (FILTER as readonly string[]).includes(f ?? '') ? (f as Filter) : 'alle';
  return mitKontext(a, async (c) => {
    // One connection runs one query at a time (transaction with context).
    const benutzer = await listBenutzer(c);
    const zuweisungen = await listZuweisungen(c);
    const standorte = await listStandorte(c);
    const regel = await aufraeumen(c);
    const kandidaten = new Set(await aufraeumKandidaten(c, regel.tage));
    const jetzt = Date.now();
    const grenze = jetzt - regel.tage * 86_400_000;
    const itAktiv = new Set(
      zuweisungen
        .filter((z) => z.rolle === 'verwaltung')
        .map((z) => z.benutzer_id)
        .filter((id) => benutzer.find((b) => b.id === id)?.aktiv),
    );
    const zeilen = benutzer.map((b) => {
      const rollen = zuweisungen.filter((z) => z.benutzer_id === b.id);
      const zuletzt = b.letzte_anmeldung?.getTime() ?? null;
      return {
        id: b.id,
        anzeigename: b.anzeigename,
        email: b.email,
        art: b.art,
        letzteAnmeldung: b.letzte_anmeldung,
        status: !b.aktiv
          ? 'Deaktiviert'
          : b.gesperrt_bis && b.gesperrt_bis.getTime() > jetzt
            ? 'Gesperrt'
            : b.eingerichtet
              ? 'Aktiv'
              : 'Eingeladen',
        rollen: rollen.map((z) => rolleText(z, a.zugriff.bereiche, standorte)),
        ohneRolle: rollen.length === 0,
        lange: zuletzt === null ? false : zuletzt < grenze,
        aufraeumen: regel.an && kandidaten.has(b.id),
        // Never oneself, never the last IT account (checked again on the server when deleting).
        loeschbar: b.id !== a.sitzung.benutzer.id && !(itAktiv.has(b.id) && itAktiv.size <= 1),
      };
    });
    const anzahl = {
      alle: zeilen.length,
      'ohne-rolle': zeilen.filter((z) => z.ohneRolle).length,
      lange: zeilen.filter((z) => z.lange).length,
    };
    return {
      filter,
      anzahl,
      aufraeumen: { ...regel, betroffen: kandidaten.size },
      tageMin: AUFRAEUMEN_TAGE_MIN,
      tageMax: AUFRAEUMEN_TAGE_MAX,
      benutzer: zeilen.filter((z) =>
        filter === 'ohne-rolle' ? z.ohneRolle : filter === 'lange' ? z.lange : true,
      ),
    };
  });
};

const uuid = z.uuid();

export const actions: Actions = {
  loeschen: async (event) => {
    const a = requireRight(event.locals, 'verwaltung');
    const ids = (await event.request.formData()).getAll('konto').map(String);
    if (ids.length === 0 || ids.length > 500 || !ids.every((id) => uuid.safeParse(id).success)) {
      return fail(400, { fehler: 'Wähle mindestens ein Konto aus.' });
    }
    try {
      const namen = await mitKontext(a, (c) =>
        benutzerLoeschen(c, ids, handelnd(a), clientIp(event)),
      );
      return { toast: namen.length === 1 ? 'Konto gelöscht.' : `${namen.length} Konten gelöscht.` };
    } catch (err) {
      if (err instanceof LoeschFehler) return fail(400, { fehler: err.message });
      throw err;
    }
  },

  aufraeumen: async (event) => {
    const a = requireRight(event.locals, 'verwaltung');
    const fd = await event.request.formData();
    const tageText = String(fd.get('tage') ?? '').trim();
    const tage = /^\d{1,4}$/.test(tageText) ? Number(tageText) : NaN;
    const an = fd.get('an') === 'on';
    try {
      await mitKontext(a, (c) => aufraeumenSetzen(c, { an, tage }, handelnd(a), clientIp(event)));
    } catch (err) {
      if (err instanceof LoeschFehler) {
        return fail(400, { feld: 'tage', fehler: err.message, werte: { an, tage: tageText } });
      }
      throw err;
    }
    return { toast: 'Aufräumen gespeichert.' };
  },
};
