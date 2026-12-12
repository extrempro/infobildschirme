// Large view of one screen (spec 6.4): what should play now and next, computed from the
// screen's current manifest like the player does, and hints for the side bar.
import { manifestPruefen, planAus, type Manifest } from '@infobildschirme/manifest';
import {
  nachDatum,
  ortsMitternacht,
  tagesVerlauf,
  zustand,
  type Ebene,
  type Ergebnis,
} from '@infobildschirme/schedule';
import type { PoolClient } from 'pg';

export const EBENE_TEXT: Record<Ebene, string> = {
  notfall: 'Notfall',
  sonder: 'Sonder-Eintrag',
  ausnahme: 'Ausnahme',
  abschaltzeit: 'Abschaltzeit',
  spielplan: 'Aus dem Spielplan',
  fest: 'Fester Eintrag',
  rueckfall: 'Kein Eintrag',
};

export interface Anzeige {
  ebene: string;
  /** What is visible: a playlist name or a short description. */
  text: string;
  playlistId: string | null;
  /** Slides of the playlist on this screen (after leaving out unfitting ones). */
  folien: number | null;
}

export interface Soll {
  jetzt: Anzeige;
  /** Next change within the next two days; null = none (or an emergency holds). */
  naechstes: { ab: Date; anzeige: Anzeige } | null;
}

/** The screen's current manifest; null if there is none yet or it does not parse. */
export async function bildschirmManifest(
  c: PoolClient,
  bildschirmId: string,
): Promise<Manifest | null> {
  const r = await c.query<{ inhalt: string }>(
    'SELECT inhalt FROM manifeste WHERE bildschirm_id = $1',
    [bildschirmId],
  );
  if (!r.rows[0]) return null;
  try {
    return manifestPruefen(JSON.parse(r.rows[0].inhalt));
  } catch {
    return null;
  }
}

function anzeige(m: Manifest, ebene: Ebene, e: Ergebnis): Anzeige {
  const kopf = { ebene: EBENE_TEXT[ebene], playlistId: null, folien: null };
  switch (e.art) {
    case 'notfall':
      return { ...kopf, text: 'Notfall-Meldung' };
    case 'aus':
      return { ...kopf, text: 'Display aus' };
    case 'rueckfall':
      if (m.wegweiser) return { ...kopf, ebene: 'Wegweiser', text: 'Wegweiser (dauerhaft)' };
      return { ...kopf, text: 'Rückfall (Logo, Uhr, Datum)' };
    case 'playlist': {
      // a wayfinding view replaces the playlists (from 0.57.0)
      if (m.wegweiser) return { ...kopf, ebene: 'Wegweiser', text: 'Wegweiser (dauerhaft)' };
      const p = m.playlists.find((x) => x.id === e.playlist_id);
      // The player shows the fallback for a playlist without slides on this screen.
      if (!p || p.folien.length === 0) {
        return { ...kopf, text: 'Rückfall (Playlist ohne Folien für dieses Format)' };
      }
      return { ...kopf, text: p.name, playlistId: p.id, folien: p.folien.length };
    }
  }
}

const schluessel = (a: Anzeige) => `${a.ebene}|${a.text}`;

/** Local date „YYYY-MM-DD“ in the time zone. */
function ortsDatum(d: Date, zeitzone: string): string {
  return new Intl.DateTimeFormat('sv-SE', { timeZone: zeitzone }).format(d);
}

/** What should play now and what comes next (today or tomorrow). */
export function sollAnzeige(m: Manifest, jetzt: Date): Soll {
  const plan = planAus(m);
  const z = zustand(plan, jetzt);
  const aktuell = anzeige(m, z.ebene, z.ergebnis);
  if (z.ergebnis.art === 'notfall') return { jetzt: aktuell, naechstes: null };

  const heute = ortsDatum(jetzt, plan.zeitzone);
  for (const datum of [heute, nachDatum(heute)]) {
    const start = ortsMitternacht(datum, plan.zeitzone).getTime();
    for (const a of tagesVerlauf(plan, datum).abschnitte) {
      const ab = new Date(start + a.von * 60_000);
      if (ab <= jetzt) continue;
      const n = anzeige(m, a.zustand.ebene, a.zustand.ergebnis);
      if (schluessel(n) !== schluessel(aktuell))
        return { jetzt: aktuell, naechstes: { ab, anzeige: n } };
    }
  }
  return { jetzt: aktuell, naechstes: null };
}

/** Image and video slides of a playlist without a version in the format (skipped). */
export async function ohneFassung(
  c: PoolClient,
  playlistId: string,
  format: 'quer' | 'hoch',
): Promise<number> {
  const r = await c.query<{ n: number }>(
    `SELECT count(*)::int AS n FROM playlist_folien pf JOIN folien f ON f.id = pf.folie_id
      WHERE pf.playlist_id = $1 AND f.medium_id IS NOT NULL
        AND NOT EXISTS (SELECT 1 FROM medien_varianten v
                         WHERE v.medium_id = f.medium_id AND v.art = $2)`,
    [playlistId, format],
  );
  return r.rows[0]?.n ?? 0;
}
