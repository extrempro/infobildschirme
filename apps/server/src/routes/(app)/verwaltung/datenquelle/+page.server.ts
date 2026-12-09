import { z } from 'zod';
import { handelnd, mitKontext, requireRight } from '#lib/server/guard.ts';
import { clientIp } from '#lib/server/request.ts';
import {
  abdeckung,
  abrufAnfordern,
  abrufProtokoll,
  anzeigegruppen,
  produktionenListe,
  produktionVorschau,
  spielplanStand,
} from '#lib/server/spielplan/lesen.ts';
import type { Actions, PageServerLoad } from './$types';

// Datenquelle Spielplan (spec 8.1, 8.2): only the IT.
export const load: PageServerLoad = async ({ locals, url }) => {
  const a = requireRight(locals, 'verwaltung');
  const gewaehlt = url.searchParams.get('produktion');
  const id = gewaehlt && z.uuid().safeParse(gewaehlt).success ? gewaehlt : null;
  return mitKontext(a, async (c) => {
    const produktionen = await produktionenListe(c);
    const vorschauId = id ?? produktionen[0]?.id ?? null;
    return {
      stand: await spielplanStand(c),
      protokoll: await abrufProtokoll(c, 20),
      abdeckung: await abdeckung(c),
      anzeigegruppen: await anzeigegruppen(c),
      produktionen,
      vorschau: vorschauId ? await produktionVorschau(c, vorschauId) : null,
    };
  });
};

export const actions: Actions = {
  abrufen: async (event) => {
    const a = requireRight(event.locals, 'verwaltung');
    await mitKontext(a, (c) => abrufAnfordern(c, handelnd(a), clientIp(event)));
    return { toast: 'Abruf angestoßen. Das Ergebnis steht gleich im Abruf-Protokoll.' };
  },
};
