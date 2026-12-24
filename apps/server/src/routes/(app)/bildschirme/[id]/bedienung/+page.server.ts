import { error, fail } from '@sveltejs/kit';
import { z } from 'zod';
import { GERAETEART_WERTE, terminalAdresse, type Terminal } from '#lib/bedienung.ts';
import {
  BildschirmFehler,
  getBildschirm,
  kuerzel,
  setBedienung,
  terminalVon,
} from '#lib/server/bildschirme.ts';
import { handelnd, mitKontext, requireRight, type Angemeldet } from '#lib/server/guard.ts';
import { clientIp } from '#lib/server/request.ts';
import type { Actions, PageServerLoad } from './$types';

async function laden(a: Angemeldet, id: string) {
  if (!z.uuid().safeParse(id).success) error(404, 'Diesen Bildschirm gibt es nicht.');
  const b = await mitKontext(a, (c) => getBildschirm(c, id));
  if (!b) error(404, 'Diesen Bildschirm gibt es nicht.');
  return b;
}

// Kind of device of one screen (spec 6.8): only the IT.
export const load: PageServerLoad = async ({ locals, params }) => {
  const a = requireRight(locals, 'verwaltung');
  const b = await laden(a, params.id);
  return {
    bildschirm: {
      id: b.id,
      name: b.name,
      kuerzel: kuerzel(b.nummer),
      gruppe: b.gruppe,
      standort: b.standort,
      art: b.geraeteart,
      adresse: terminalVon(b)?.adresse ?? '',
    },
  };
};

export const actions: Actions = {
  default: async (event) => {
    const a = requireRight(event.locals, 'verwaltung');
    const b = await laden(a, event.params.id);
    const form = await event.request.formData();
    const art = z.enum(GERAETEART_WERTE).safeParse(form.get('art'));
    if (!art.success) return fail(400, { feld: 'art', fehler: 'Wähle, was das Gerät ist.' });
    let terminal: Terminal | null = null;
    if (art.data === 'terminal') {
      const g = terminalAdresse(String(form.get('adresse') ?? ''));
      if (g.fehler !== undefined) return fail(400, { feld: 'adresse', fehler: g.fehler });
      terminal = { profil: 'intranet', adresse: g.adresse };
    }
    try {
      await mitKontext(a, (c) => setBedienung(c, b, terminal, handelnd(a), clientIp(event)));
    } catch (err) {
      if (err instanceof BildschirmFehler) return fail(400, { feld: 'art', fehler: err.message });
      throw err;
    }
    return { toast: terminal ? 'Gespeichert als Terminal.' : 'Gespeichert als Bildschirm.' };
  },
};
