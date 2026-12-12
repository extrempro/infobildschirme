import { fail } from '@sveltejs/kit';
import { z } from 'zod';
import { readSetting } from '#lib/server/config.ts';
import { handelnd, mitKontext, requireRight } from '#lib/server/guard.ts';
import { clientIp } from '#lib/server/request.ts';
import {
  abdeckung,
  abrufAnfordern,
  abrufProtokoll,
  produktionenListe,
  produktionVorschau,
  spielplanStand,
  terminarten,
  terminartenSetzen,
} from '#lib/server/spielplan/lesen.ts';
import {
  EinstellungFehler,
  einlassListe,
  einlassSetzen,
  spielplanAdresseSetzen,
  spielplanEintrag,
} from '#lib/server/spielplan/einstellung.ts';
import type { Actions, PageServerLoad } from './$types';

/** Only for the E2E tests (invented API on the same machine). */
const loopback = () => readSetting('SPIELPLAN_ERLAUBE_LOOPBACK') === '1';

// Datenquelle Spielplan (spec 8.1, 8.2): only the IT.
export const load: PageServerLoad = async ({ locals, url }) => {
  const a = requireRight(locals, 'verwaltung');
  const gewaehlt = url.searchParams.get('produktion');
  const id = gewaehlt && z.uuid().safeParse(gewaehlt).success ? gewaehlt : null;
  return mitKontext(a, async (c) => {
    const produktionen = await produktionenListe(c);
    const vorschauId = id ?? produktionen[0]?.id ?? null;
    const eintrag = await spielplanEintrag(c);
    return {
      // undefined = no entry: the worker uses SPIELPLAN_URL from its configuration
      adresse:
        eintrag === undefined
          ? { art: 'konfiguration' as const }
          : { art: 'eintrag' as const, url: eintrag },
      einlass: await einlassListe(c),
      stand: await spielplanStand(c),
      protokoll: await abrufProtokoll(c, 20),
      abdeckung: await abdeckung(c),
      terminarten: await terminarten(c),
      produktionen,
      vorschau: vorschauId ? await produktionVorschau(c, vorschauId) : null,
    };
  });
};

export const actions: Actions = {
  adresse: async (event) => {
    const a = requireRight(event.locals, 'verwaltung');
    const roh = String((await event.request.formData()).get('adresse') ?? '');
    try {
      await mitKontext(a, (c) =>
        spielplanAdresseSetzen(c, roh, handelnd(a), clientIp(event), loopback()),
      );
    } catch (err) {
      if (err instanceof EinstellungFehler)
        return fail(400, { feld: 'adresse', fehler: err.message, wert: roh });
      throw err;
    }
    return {
      toast:
        roh.trim() === ''
          ? 'Abruf abgeschaltet.'
          : 'Adresse gespeichert. Der Abruf läuft, das Ergebnis steht gleich im Protokoll.',
    };
  },

  einlass: async (event) => {
    const a = requireRight(event.locals, 'verwaltung');
    const fd = await event.request.formData();
    const bereich = String(fd.get('bereich') ?? '');
    const roh = String(fd.get('minuten') ?? '');
    if (!z.uuid().safeParse(bereich).success)
      return fail(400, {
        feld: 'einlass',
        bereich,
        fehler: 'Diesen Bereich gibt es nicht.',
        wert: roh,
      });
    try {
      await mitKontext(a, (c) => einlassSetzen(c, bereich, roh, handelnd(a), clientIp(event)));
    } catch (err) {
      if (err instanceof EinstellungFehler)
        return fail(400, { feld: 'einlass', bereich, fehler: err.message, wert: roh });
      throw err;
    }
    return { toast: 'Einlass gespeichert. Die Bildschirme übernehmen ihn gleich.' };
  },

  abrufen: async (event) => {
    const a = requireRight(event.locals, 'verwaltung');
    await mitKontext(a, (c) => abrufAnfordern(c, handelnd(a), clientIp(event)));
    return { toast: 'Abruf angestoßen. Das Ergebnis steht gleich im Abruf-Protokoll.' };
  },

  // Kinds of performance that never appear (from 0.73.0): a ticked box shows the kind.
  terminarten: async (event) => {
    const a = requireRight(event.locals, 'verwaltung');
    const fd = await event.request.formData();
    const bekannt = fd.getAll('bekannt').map(String);
    const zeigen = new Set(fd.getAll('zeigen').map(String));
    if (bekannt.length > 200 || bekannt.some((t) => t.length < 1 || t.length > 120)) {
      return fail(400, { fehler: 'Die Terminarten sind ungültig. Lade die Seite neu.' });
    }
    await mitKontext(a, (c) =>
      terminartenSetzen(
        c,
        bekannt.filter((t) => !zeigen.has(t)),
        handelnd(a),
        clientIp(event),
      ),
    );
    return { toast: 'Terminarten gespeichert. Der Abruf läuft gleich.' };
  },
};
