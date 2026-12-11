// Check of template slides per group (decision 12/2026): a "Fokus" slide gets only the
// performances of the display groups its screen's group shows, within the snapshot window.
// Without any it is skipped (or shown without dates) – this says so before the screens show
// only the fallback.
import type { PoolClient } from 'pg';
import { SPIELPLAN_TAGE } from './manifest/bauen.ts';
import { VORLAGEN } from './vorlagen.ts';

export interface VorlagenZeile {
  playlist_id: string;
  playlist: string;
  folie_id: string;
  vorlage: 'fokus' | 'heute' | 'auswahl' | 'monat';
  leer: string | null;
  /** Title of the production; null = no longer in the Spielplan (warned at the slide). */
  produktion: string | null;
  gruppe_id: string;
  gruppe: string;
  anzeigegruppen: number;
  /** Performances of the production in the window that the group shows; for an automatic
   *  selection the number of matching productions. */
  termine: number;
}

export interface VorlagenHinweis {
  playlist_id: string;
  /** null = about all template slides of the playlist in this group */
  folie_id: string | null;
  gruppe_id: string;
  schwere: 'warnung' | 'info';
  text: string;
}

/**
 * Template slides of the playlists with the groups they run in (current entries only).
 * `gruppeId` limits it to one group.
 */
export async function vorlagenZeilen(
  c: PoolClient,
  playlistIds: string[],
  gruppeId: string | null = null,
): Promise<VorlagenZeile[]> {
  if (playlistIds.length === 0) return [];
  const r = await c.query<VorlagenZeile>(
    `WITH f AS (
       SELECT pf.playlist_id, p.name AS playlist, pf.position, f.id, f.vorlage, f.einstellungen,
              f.einstellungen ->> 'leer' AS leer, sp.id AS produktion_id, sp.titel AS produktion
         FROM playlist_folien pf
         JOIN playlists p ON p.id = pf.playlist_id
         JOIN folien f ON f.id = pf.folie_id
         LEFT JOIN spielplan_produktionen sp
                ON f.vorlage = 'fokus' AND sp.aktiv AND sp.id::text = f.einstellungen ->> 'produktion'
        WHERE f.art = 'vorlage' AND pf.playlist_id = ANY ($1::uuid[])
     ), g AS (
       SELECT DISTINCT z.playlist_id, gr.id, gr.name, gr.anzeigegruppen
         FROM zeitplan_eintraege z JOIN gruppen gr ON gr.id = z.gruppe_id
        WHERE z.playlist_id = ANY ($1::uuid[])
          AND ($2::uuid IS NULL OR gr.id = $2)
          AND (z.datum IS NULL OR z.datum >= (now() AT TIME ZONE 'Europe/Berlin')::date)
     )
     SELECT f.playlist_id, f.playlist, f.id AS folie_id, f.vorlage, f.leer, f.produktion,
            g.id AS gruppe_id, g.name AS gruppe,
            cardinality(g.anzeigegruppen)::int AS anzeigegruppen,
            CASE WHEN f.vorlage = 'auswahl' THEN
              (SELECT count(DISTINCT t.produktion_id)::int
                 FROM spielplan_termine t
                 JOIN spielplan_produktionen a ON a.id = t.produktion_id AND a.aktiv
                WHERE t.anzeigegruppen && g.anzeigegruppen
                  AND t.beginn > now()
                  AND t.beginn < (date_trunc('day', now() AT TIME ZONE 'Europe/Berlin')
                                  + make_interval(days => LEAST(
                                      coalesce((f.einstellungen ->> 'tage')::int, $3), $3)))
                                 AT TIME ZONE 'Europe/Berlin'
                  AND (jsonb_array_length(coalesce(f.einstellungen -> 'spielstaetten', '[]')) = 0
                       OR f.einstellungen -> 'spielstaetten' ? t.spielstaette)
                  AND (jsonb_array_length(coalesce(f.einstellungen -> 'sparten', '[]')) = 0
                       OR f.einstellungen -> 'sparten' ? a.sparte)
                  AND NOT coalesce(f.einstellungen -> 'ausschliessen', '[]') ? t.produktion_id::text)
            ELSE
              (SELECT count(*)::int FROM spielplan_termine t
                WHERE t.produktion_id = f.produktion_id AND t.anzeigegruppen && g.anzeigegruppen
                  AND t.beginn > now()
                  AND t.beginn < (date_trunc('day', now() AT TIME ZONE 'Europe/Berlin')
                                  + make_interval(days => $3)) AT TIME ZONE 'Europe/Berlin')
            END AS termine
       FROM f JOIN g ON g.playlist_id = f.playlist_id
      ORDER BY g.name, f.playlist, f.position`,
    [playlistIds, gruppeId, SPIELPLAN_TAGE],
  );
  return r.rows;
}

/** Name of a template slide in texts. */
export function folienName(z: Pick<VorlagenZeile, 'vorlage' | 'produktion'>): string {
  if (z.vorlage === 'heute') return VORLAGEN.heute;
  if (z.vorlage === 'monat') return VORLAGEN.monat;
  if (z.vorlage === 'auswahl') return VORLAGEN.auswahl;
  return `${VORLAGEN.fokus}: ${z.produktion ?? 'Produktion fehlt'}`;
}

/** Hints from the rows: groups without display groups, "Fokus" slides without dates. */
export function vorlagenHinweise(zeilen: VorlagenZeile[]): VorlagenHinweis[] {
  const h: VorlagenHinweis[] = [];
  const ohneGruppen = new Set<string>();
  for (const z of zeilen) {
    if (z.anzeigegruppen === 0) {
      const schluessel = `${z.gruppe_id}|${z.playlist_id}`;
      if (ohneGruppen.has(schluessel)) continue;
      ohneGruppen.add(schluessel);
      h.push({
        playlist_id: z.playlist_id,
        folie_id: null,
        gruppe_id: z.gruppe_id,
        schwere: 'warnung',
        text: `Die Gruppe „${z.gruppe}“ zeigt keine Anzeigegruppe der Spielplan-API: Vorlagen-Folien von „${z.playlist}“ bleiben dort leer oder werden übersprungen. Die IT wählt sie unter „Bildschirme → Gruppen“.`,
      });
      continue;
    }
    if (z.vorlage === 'auswahl') {
      if (z.termine > 0) continue;
      h.push({
        playlist_id: z.playlist_id,
        folie_id: z.folie_id,
        gruppe_id: z.gruppe_id,
        schwere: 'warnung',
        text: `„${folienName(z)}“ (in „${z.playlist}“) findet in der Gruppe „${z.gruppe}“ keine Produktion: Keine passenden Termine für ihre Anzeigegruppen, Spielstätten und Sparten im gewählten Zeitraum. Die Folie entfällt dort.`,
      });
      continue;
    }
    // A missing production is warned at the slide itself.
    if (z.vorlage !== 'fokus' || z.produktion === null || z.termine > 0) continue;
    const zeigen = z.leer === 'zeigen';
    h.push({
      playlist_id: z.playlist_id,
      folie_id: z.folie_id,
      gruppe_id: z.gruppe_id,
      schwere: zeigen ? 'info' : 'warnung',
      text: `„${folienName(z)}“ (in „${z.playlist}“) ${zeigen ? 'erscheint in der Gruppe „' + z.gruppe + '“ ohne Termine' : 'wird in der Gruppe „' + z.gruppe + '“ übersprungen'}: keine Termine in den nächsten ${SPIELPLAN_TAGE} Tagen für ihre Anzeigegruppen. Die IT prüft die Anzeigegruppen unter „Bildschirme → Gruppen“.`,
    });
  }
  return h;
}
