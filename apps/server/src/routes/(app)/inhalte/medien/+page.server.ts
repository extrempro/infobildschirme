import { inhaltsBereiche } from '#lib/server/auth/rights.ts';
import { mitInhaltsKontext, requireRight } from '#lib/server/guard.ts';
import { listMedien, medienKuerzel } from '#lib/server/inhalte.ts';
import { medienPfad } from '#lib/server/medien/ablage.ts';
import { limitFromEnv } from '#lib/server/ratelimit.ts';
import type { PageServerLoad } from './$types';

export const load: PageServerLoad = async ({ locals }) => {
  const a = requireRight(locals, 'inhalte');
  const ids = inhaltsBereiche(a.zugriff);
  const medien = await mitInhaltsKontext(a, listMedien);
  return {
    medien: medien.map((m) => ({
      id: m.id,
      kuerzel: medienKuerzel(m.nummer),
      name: m.name,
      art: m.art,
      status: m.status,
      fehler: m.fehler,
      bereich: m.bereich,
      erstellt_am: m.erstellt_am.toISOString(),
      vorschau: m.vorschau,
      querformat: m.querformat,
      hochformat: m.hochformat,
      dauer_ms: m.dauer_ms,
      verwendet: m.verwendet,
    })),
    bereiche: a.zugriff.bereiche
      .filter((b) => ids.includes(b.id))
      .map((b) => ({ id: b.id, name: b.name })),
    eingerichtet: medienPfad() !== null,
    grenzen: {
      bildMb: limitFromEnv('MEDIEN_MAX_BILD_MB', 50),
      videoMb: limitFromEnv('MEDIEN_MAX_VIDEO_MB', 2048),
    },
  };
};
