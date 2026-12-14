import { error } from '@sveltejs/kit';
import { ROLLEN_NAMEN } from '#lib/server/auth/rights.ts';
import { requireLogin } from '#lib/server/guard.ts';
import { eigeneKapitel, inhalt, nachbarn, themaMit, themen } from '#lib/server/handbuch.ts';
import type { PageServerLoad } from './$types';

export const load: PageServerLoad = ({ locals, params, url }) => {
  const a = requireLogin(locals);
  const t = themaMit(params.thema);
  if (!t) error(404, 'Dieses Thema gibt es im Handbuch nicht.');
  const rollen = a.zugriff.rollen.map((r) => r.rolle);
  const eigen = eigeneKapitel(rollen);
  // Other chapters show when asked for, or when the topic itself is in one of them.
  const alle = url.searchParams.get('alle') === '1' || !eigen.includes(t.rolle as never);
  const { vor, nach } = nachbarn(t.id);
  return {
    thema: {
      id: t.id,
      titel: t.titel,
      kurz: t.kurz,
      gruppe: t.gruppe,
      seite: t.seite,
      bloecke: t.bloecke,
      kapitel: ROLLEN_NAMEN[t.rolle as keyof typeof ROLLEN_NAMEN],
    },
    alle,
    inhalt: inhalt(rollen, alle),
    vor: vor && { id: vor.id, titel: vor.titel },
    nach: nach && { id: nach.id, titel: nach.titel },
    suche: themen().map((x) => ({
      id: x.id,
      titel: x.titel,
      kurz: x.kurz,
      kapitel: ROLLEN_NAMEN[x.rolle as keyof typeof ROLLEN_NAMEN],
      volltext: x.volltext,
    })),
  };
};
