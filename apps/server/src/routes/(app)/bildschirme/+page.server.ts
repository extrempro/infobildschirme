import { z } from 'zod';
import { bildschirmStatus, STATUS_TEXT } from '#lib/server/bildschirm-status.ts';
import { kuerzel, listBildschirme, listGruppenMitAnzahl } from '#lib/server/bildschirme.ts';
import { darf } from '#lib/server/auth/rights.ts';
import { wiedergabeAus } from '#lib/server/flotte.ts';
import { mitKontext, requireRight } from '#lib/server/guard.ts';
import type { PageServerLoad } from './$types';

export const load: PageServerLoad = async ({ locals, url }) => {
  const a = requireRight(locals, 'bildschirme');
  const g = url.searchParams.get('gruppe');
  const gruppe = g && z.uuid().safeParse(g).success ? g : null;
  const ansicht = url.searchParams.get('ansicht') === 'wand' ? 'wand' : 'liste';
  return mitKontext(a, async (c) => {
    const gruppen = await listGruppenMitAnzahl(c);
    const liste = await listBildschirme(c, gruppe);
    const jetzt = Date.now();
    return {
      darfKoppeln: darf(a.zugriff, 'verwaltung'),
      gruppe,
      ansicht,
      gruppen: gruppen
        .filter((x) => x.bildschirme > 0)
        .map((x) => ({ id: x.id, name: x.name, anzahl: x.bildschirme })),
      bildschirme: liste.map((b) => {
        const s = bildschirmStatus(
          { letzterHeartbeat: b.letzter_heartbeat, messwerte: b.messwerte, gesperrt: b.gesperrt },
          jetzt,
        );
        const w = wiedergabeAus(b.messwerte as Record<string, unknown>);
        const laeuft = s.status === 'online' || s.status === 'warnung';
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
          // What the UI reported last (wall view); only while the screen reports.
          inhalt: laeuft
            ? {
                text: w.playlist ?? w.zustand,
                folie:
                  w.playlist && w.folie !== null && w.folien
                    ? `Folie ${w.folie} von ${w.folien}`
                    : null,
              }
            : null,
        };
      }),
    };
  });
};
