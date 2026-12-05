import { z } from 'zod';
import { bildschirmStatus, STATUS_TEXT } from '#lib/server/bildschirm-status.ts';
import { kuerzel, listBildschirme, listGruppenMitAnzahl } from '#lib/server/bildschirme.ts';
import { darf } from '#lib/server/auth/rights.ts';
import { mitKontext, requireRight } from '#lib/server/guard.ts';
import type { PageServerLoad } from './$types';

export const load: PageServerLoad = async ({ locals, url }) => {
  const a = requireRight(locals, 'bildschirme');
  const g = url.searchParams.get('gruppe');
  const gruppe = g && z.uuid().safeParse(g).success ? g : null;
  return mitKontext(a, async (c) => {
    const gruppen = await listGruppenMitAnzahl(c);
    const liste = await listBildschirme(c, gruppe);
    const jetzt = Date.now();
    return {
      darfKoppeln: darf(a.zugriff, 'verwaltung'),
      gruppe,
      gruppen: gruppen
        .filter((x) => x.bildschirme > 0)
        .map((x) => ({ id: x.id, name: x.name, anzahl: x.bildschirme })),
      bildschirme: liste.map((b) => {
        const s = bildschirmStatus(
          { letzterHeartbeat: b.letzter_heartbeat, messwerte: b.messwerte, gesperrt: b.gesperrt },
          jetzt,
        );
        return {
          id: b.id,
          kuerzel: kuerzel(b.nummer),
          name: b.name,
          gruppe: b.gruppe,
          standort: b.standort,
          ausrichtung: b.ausrichtung,
          letzteMeldung: b.letzter_heartbeat,
          status: s.status,
          statusText: STATUS_TEXT[s.status],
          gruende: s.gruende,
        };
      }),
    };
  });
};
