import { fail } from '@sveltejs/kit';
import { z } from 'zod';
import { darf, inhaltsBereiche } from '#lib/server/auth/rights.ts';
import { handelnd, mitInhaltsKontext, mitKontext, requireRight } from '#lib/server/guard.ts';
import { deleteMedium, InhaltFehler, medienKuerzel } from '#lib/server/inhalte.ts';
import { medienPfad } from '#lib/server/medien/ablage.ts';
import { medienSeite, MEDIEN_SCHRITT, sucheLesen } from '#lib/server/medien-liste.ts';
import { limitFromEnv } from '#lib/server/ratelimit.ts';
import { clientIp } from '#lib/server/request.ts';
import { inBereichKopieren, inBereichVerschieben } from '#lib/server/umzug.ts';
import type { Actions, PageServerLoad } from './$types';

// Medien (spec 7.1, overview from 0.85.0): search, filters, sorting and paging on the server.
export const load: PageServerLoad = async ({ locals, url }) => {
  const a = requireRight(locals, 'inhalte');
  const ids = inhaltsBereiche(a.zugriff);
  const suche = sucheLesen(url.searchParams);
  const s = await mitInhaltsKontext(a, (c) => medienSeite(c, suche));
  const it = darf(a.zugriff, 'verwaltung');
  return {
    suche,
    schritt: MEDIEN_SCHRITT,
    treffer: s.treffer,
    gesamt: s.gesamt,
    bytes: s.bytes,
    anzahl: s.anzahl,
    medien: s.medien.map((m) => ({
      id: m.id,
      kuerzel: medienKuerzel(m.nummer),
      name: m.name,
      art: m.art,
      status: m.status,
      fehler: m.fehler,
      bereich: m.bereich,
      erstellt_am: m.erstellt_am.toISOString(),
      erstellt_von: m.erstellt_von,
      vorschau: m.vorschau,
      querformat: m.quer,
      hochformat: m.hoch,
      dauer_ms: m.dauer_ms,
      groesse: Number(m.groesse),
      breite: m.breite,
      hoehe: m.hoehe,
      nutzbar_bis: m.nutzbar_bis,
      verwendet: m.verwendet,
    })),
    bereiche: a.zugriff.bereiche
      .filter((b) => ids.includes(b.id))
      .map((b) => ({ id: b.id, name: b.name })),
    // „In anderen Bereich“ as bulk action: IT only, like on the detail page (from 0.75.0)
    zielBereiche: it ? a.zugriff.bereiche.map((b) => ({ id: b.id, name: b.name })) : [],
    eingerichtet: medienPfad() !== null,
    grenzen: {
      bildMb: limitFromEnv('MEDIEN_MAX_BILD_MB', 50),
      videoMb: limitFromEnv('MEDIEN_MAX_VIDEO_MB', 2048),
    },
  };
};

function auswahl(f: FormData): string[] | null {
  const ids = f.getAll('medium').map(String);
  return ids.length > 0 && ids.length <= 500 && ids.every((x) => z.uuid().safeParse(x).success)
    ? [...new Set(ids)]
    : null;
}

export const actions: Actions = {
  // Bulk delete (from 0.85.0): only media that are used nowhere; the rest stays and is named.
  loeschen: async (event) => {
    const a = requireRight(event.locals, 'inhalte');
    const ids = auswahl(await event.request.formData());
    if (!ids) return fail(400, { fehler: 'Wähle mindestens ein Medium aus.' });
    let geloescht = 0;
    const bleiben: string[] = [];
    for (const id of ids) {
      try {
        await mitInhaltsKontext(a, (c) => deleteMedium(c, id, handelnd(a), clientIp(event)));
        geloescht++;
      } catch (err) {
        if (!(err instanceof InhaltFehler)) throw err;
        bleiben.push(id);
      }
    }
    return {
      toast:
        bleiben.length === 0
          ? `${geloescht === 1 ? '1 Medium' : `${geloescht} Medien`} gelöscht.`
          : `${geloescht} gelöscht, ${bleiben.length} werden noch verwendet und bleiben.`,
      bleiben,
    };
  },

  // Bulk copy or move into another area (IT only, from 0.85.0): all or nothing.
  bereich: async (event) => {
    const a = requireRight(event.locals, 'verwaltung');
    const f = await event.request.formData();
    const ids = auswahl(f);
    const ziel = String(f.get('ziel') ?? '');
    const wie = f.get('wie') === 'verschieben' ? 'verschieben' : 'kopieren';
    if (!ids) return fail(400, { fehler: 'Wähle mindestens ein Medium aus.' });
    if (!z.uuid().safeParse(ziel).success || !a.zugriff.bereiche.some((b) => b.id === ziel)) {
      return fail(400, { fehler: 'Wähle einen Bereich.' });
    }
    try {
      await mitKontext(a, async (c) => {
        for (const id of ids) {
          await (wie === 'kopieren' ? inBereichKopieren : inBereichVerschieben)(
            c,
            'medium',
            id,
            ziel,
            handelnd(a),
            clientIp(event),
          );
        }
      });
    } catch (err) {
      if (err instanceof InhaltFehler) return fail(400, { fehler: err.message });
      throw err;
    }
    const n = ids.length === 1 ? '1 Medium' : `${ids.length} Medien`;
    return { toast: `${n} ${wie === 'kopieren' ? 'kopiert' : 'verschoben'}.`, bleiben: [] };
  },
};
