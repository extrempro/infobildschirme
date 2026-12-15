import { error, fail, redirect } from '@sveltejs/kit';
import { z } from 'zod';
import { readSetting } from '#lib/server/config.ts';
import {
  abrufAnfordern,
  abrufProtokoll,
  aendern,
  ART_TEXT,
  DatenquelleFehler,
  getDatenquelle,
  loeschen,
  nutzung,
} from '#lib/server/datenquellen.ts';
import { darf } from '#lib/server/auth/rights.ts';
import { playlistKuerzel } from '#lib/server/inhalte.ts';
import { handelnd, mitKontext, requireRight, type Angemeldet } from '#lib/server/guard.ts';
import { clientIp } from '#lib/server/request.ts';
import { SCHWEREGRADE } from '#lib/server/zabbix/api.ts';
import { formularLesen } from '../formular.ts';
import type { Actions, PageServerLoad } from './$types';

async function laden(a: Angemeldet, id: string) {
  if (!z.uuid().safeParse(id).success) error(404, 'Diese Datenquelle gibt es nicht.');
  const d = await mitKontext(a, (c) => getDatenquelle(c, id));
  if (!d) error(404, 'Diese Datenquelle gibt es nicht.');
  return d;
}

export const load: PageServerLoad = async ({ locals, params }) => {
  const a = requireRight(locals, 'verwaltung');
  const d = await laden(a, params.id);
  const [protokoll, genutzt] = await mitKontext(a, (c) =>
    Promise.all([abrufProtokoll(c, d.id), nutzung(c, d.id)]),
  );
  return {
    genutzt: genutzt.map((p) => ({ ...p, kuerzel: playlistKuerzel(p.nummer) })),
    darfInhalte: darf(a.zugriff, 'inhalte'),
    quelle: {
      id: d.id,
      kuerzel: d.kuerzel,
      name: d.name,
      art: ART_TEXT[d.art].name,
      bereich: d.bereich,
      adresse: d.adresse,
      geheimnis: d.geheimnis,
      aktiv: d.aktiv,
      standAm: d.stand_am,
      letzterAbruf: d.letzter_abruf,
      fehler: d.letzter_fehler,
      stand: d.stand
        ? {
            version: d.stand.version,
            hosts: d.stand.hosts,
            probleme: d.stand.probleme.map((n, i) => ({ grad: SCHWEREGRADE[i]!, n })).reverse(),
          }
        : null,
    },
    protokoll,
  };
};

const loopback = () => readSetting('SPIELPLAN_ERLAUBE_LOOPBACK') === '1';

export const actions: Actions = {
  speichern: async (event) => {
    const a = requireRight(event.locals, 'verwaltung');
    const d = await laden(a, event.params.id);
    const r = formularLesen(await event.request.formData());
    if ('fehler' in r) return fail(400, { werte: r.werte, ...r.fehler });
    try {
      await mitKontext(a, (c) => aendern(c, d, r.daten, handelnd(a), clientIp(event), loopback()));
    } catch (err) {
      if (err instanceof DatenquelleFehler)
        return fail(400, { werte: r.werte, feld: 'adresse', fehler: err.message });
      throw err;
    }
    return { toast: 'Datenquelle gespeichert. Der Server ruft sie gleich ab.' };
  },
  abrufen: async (event) => {
    const a = requireRight(event.locals, 'verwaltung');
    const d = await laden(a, event.params.id);
    await mitKontext(a, (c) => abrufAnfordern(c, d, handelnd(a), clientIp(event)));
    return { toast: 'Abruf angefordert. Das Ergebnis steht gleich im Protokoll.' };
  },
  loeschen: async (event) => {
    const a = requireRight(event.locals, 'verwaltung');
    const d = await laden(a, event.params.id);
    try {
      await mitKontext(a, (c) => loeschen(c, d, handelnd(a), clientIp(event)));
    } catch (err) {
      if (err instanceof DatenquelleFehler) return fail(409, { loeschFehler: err.message });
      throw err;
    }
    redirect(303, '/verwaltung/datenquellen?geloescht');
  },
};
