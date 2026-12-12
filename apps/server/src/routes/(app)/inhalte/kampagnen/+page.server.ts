import { bereicheMit } from '#lib/server/auth/rights.ts';
import { mitInhaltsKontext, requireRight } from '#lib/server/guard.ts';
import {
  HOCHFORMAT_TEXT,
  kampagnePruefen,
  kampagnenKuerzel,
  listKampagnen,
  pruefDaten,
  verteilungsstand,
} from '#lib/server/kampagnen.ts';
import { letzterTag } from '@infobildschirme/manifest';
import type { PageServerLoad } from './$types';

// Campaigns (spec 7.5): period, versions, rights, warnings per campaign.
export const load: PageServerLoad = async ({ locals }) => {
  const a = requireRight(locals, 'inhalte');
  const kampagnen = await mitInhaltsKontext(a, async (c) => {
    const liste = await listKampagnen(c);
    const stand = await verteilungsstand(
      c,
      liste.filter((k) => k.status === 'veroeffentlicht').map((k) => k.id),
    );
    return Promise.all(
      liste.map(async (k) => {
        const h = k.status === 'beendet' ? [] : kampagnePruefen(k, await pruefDaten(c, k));
        return {
          id: k.id,
          kuerzel: kampagnenKuerzel(k.nummer),
          produktion: k.produktion ?? 'Produktion nicht mehr im Spielplan',
          status: k.status,
          beendet_grund: k.beendet_grund,
          start: k.start,
          ende: k.ende,
          bis: letzterTag(k.ende, k.letzte_vorstellung, k.rechte_bis),
          rechte_bis: k.rechte_bis,
          hochformat: HOCHFORMAT_TEXT[k.hochformat],
          material: k.quer_medium_id !== null,
          fehler: h.filter((x) => x.schwere === 'fehler').length,
          warnungen: h.filter((x) => x.schwere === 'warnung').length,
          aktiv_ab: k.aktiv_ab,
          verteilt: stand.get(k.id) ?? null,
        };
      }),
    );
  });
  return { kampagnen, darfAnlegen: bereicheMit(a.zugriff, 'kampagnen').length > 0 };
};
