import { requireRight, mitKontext } from '#lib/server/guard.ts';
import { ART_TEXT, listDatenquellen } from '#lib/server/datenquellen.ts';
import type { PageServerLoad } from './$types';

// Verwaltung › Datenquellen (0.112.0): the Spielplan and further sources such as Zabbix.
export const load: PageServerLoad = async ({ locals }) => {
  const a = requireRight(locals, 'verwaltung');
  const liste = await mitKontext(a, (c) => listDatenquellen(c));
  return {
    quellen: liste.map((d) => ({
      id: d.id,
      kuerzel: d.kuerzel,
      name: d.name,
      bereich: d.bereich,
      art: ART_TEXT[d.art].name,
      aktiv: d.aktiv,
      hosts: d.stand?.hosts ?? null,
      probleme: d.stand ? d.stand.probleme.reduce((x, y) => x + y, 0) : null,
      letzterAbruf: d.letzter_abruf,
      fehler: d.letzter_fehler,
    })),
  };
};
