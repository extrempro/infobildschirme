import { fail, redirect } from '@sveltejs/kit';
import { z } from 'zod';
import { readSetting } from '#lib/server/config.ts';
import { anlegen, DatenquelleFehler } from '#lib/server/datenquellen.ts';
import { handelnd, mitKontext, requireRight } from '#lib/server/guard.ts';
import { clientIp } from '#lib/server/request.ts';
import { formularLesen } from '../formular.ts';
import type { Actions, PageServerLoad } from './$types';

export const load: PageServerLoad = async ({ locals }) => {
  const a = requireRight(locals, 'verwaltung');
  return { bereiche: a.zugriff.bereiche.map((b) => ({ id: b.id, name: b.name })) };
};

export const actions: Actions = {
  default: async (event) => {
    const a = requireRight(event.locals, 'verwaltung');
    const f = await event.request.formData();
    const bereich = String(f.get('bereich') ?? '');
    const r = formularLesen(f);
    const werte = { ...r.werte, bereich };
    if (!z.uuid().safeParse(bereich).success || !a.zugriff.bereiche.some((b) => b.id === bereich)) {
      return fail(400, { werte, feld: 'bereich', fehler: 'Wähle den Bereich der Bildschirme.' });
    }
    if ('fehler' in r) return fail(400, { werte, ...r.fehler });
    let id: string;
    try {
      id = await mitKontext(a, (c) =>
        anlegen(
          c,
          bereich,
          'zabbix',
          r.daten,
          handelnd(a),
          clientIp(event),
          readSetting('SPIELPLAN_ERLAUBE_LOOPBACK') === '1',
        ),
      );
    } catch (err) {
      if (err instanceof DatenquelleFehler)
        return fail(400, { werte, feld: 'adresse', fehler: err.message });
      throw err;
    }
    redirect(303, `/verwaltung/datenquellen/${id}?angelegt`);
  },
};
