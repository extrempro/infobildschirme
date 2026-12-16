import { istDatum, nachDatum, ortsMitternacht, tagesVerlauf } from '@infobildschirme/schedule';
import { darf } from '#lib/server/auth/rights.ts';
import { mitInhaltsKontext, requireRight } from '#lib/server/guard.ts';
import { listAusnahmen, listPlaylists, listZeitplaene } from '#lib/server/inhalte.ts';
import {
  EBENE_TEXT,
  fenster,
  gruppenPlan,
  jetztDanach,
  wochenTag,
  ZEITZONE,
} from '#lib/server/zeitplan-ansicht.ts';
import type { PageServerLoad } from './$types';

// Zeitpläne (spec 9.1): one timeline of a day over all groups with what plays
// now; the groups open their week, entries and shutdown time.
export const load: PageServerLoad = async ({ locals, url }) => {
  const a = requireRight(locals, 'inhalte');
  const { heute, ende } = fenster();
  const roh = url.searchParams.get('tag');
  const tag = roh && istDatum(roh) && roh >= heute && roh <= ende ? roh : heute;
  const jetzt = new Date();
  const minute =
    tag === heute
      ? Math.floor((jetzt.getTime() - ortsMitternacht(heute, ZEITZONE).getTime()) / 60_000)
      : null;

  const { gruppen, ausnahmen, playlists } = await mitInhaltsKontext(a, async (c) => {
    const liste = await listZeitplaene(c);
    const gruppen = [];
    for (const g of liste) {
      const gp = await gruppenPlan(c, g.id, tag, tag);
      if (!gp) continue;
      const t = wochenTag(gp, tagesVerlauf(gp.plan, tag));
      gruppen.push({
        id: g.id,
        name: g.name,
        bereich: g.bereich,
        bereich_id: g.bereich_id,
        bildschirme: g.bildschirme,
        eintraege: gp.eintraege.length,
        laenge: t.laenge,
        balken: t.balken,
        ...jetztDanach(gp, t, minute),
      });
    }
    return {
      gruppen,
      ausnahmen: (await listAusnahmen(c)).filter((x) => x.bis >= heute),
      playlists: await listPlaylists(c),
    };
  });
  const vorwahlId = url.searchParams.get('playlist');
  const vorwahl = playlists.find((p) => p.id === vorwahlId) ?? null;
  return {
    tag,
    heute,
    morgen: nachDatum(heute),
    ende,
    minute,
    gruppen: vorwahl ? gruppen.filter((g) => g.bereich_id === vorwahl.bereich_id) : gruppen,
    ausnahmen: ausnahmen.slice(0, 3),
    ausnahmenAnzahl: ausnahmen.length,
    ebenen: EBENE_TEXT,
    vorwahl: vorwahl ? { id: vorwahl.id, name: vorwahl.name } : null,
    mehrereBereiche: new Set(gruppen.map((g) => g.bereich_id)).size > 1,
    // only the IT creates groups: the empty state links there
    darfGruppen: darf(a.zugriff, 'verwaltung'),
  };
};
