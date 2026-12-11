// Preview of the player UI in the admin UI (spec 9.1 „Zeitreise“): the real player UI runs
// in a frame below /vorschau/player/<group>/<format>/ and asks this server instead of the
// agent. The manifest is built like for a screen of the group, without an emergency.
import { manifestPruefen, type Manifest } from '@infobildschirme/manifest';
import { existsSync } from 'node:fs';
import { resolve } from 'node:path';
import type { Pool, PoolClient } from 'pg';
import { readSetting } from './config.ts';
import {
  bestandLaden,
  manifestFuer,
  type BildschirmZeile,
  type EintragZeile,
} from './manifest/bauen.ts';
import { fenster, gruppenPlan } from './zeitplan-ansicht.ts';

export type Format = 'quer' | 'hoch';

/** Folder of the built player UI (apps/player-web/dist); null if it is not there. */
export function playerWebPfad(env: NodeJS.ProcessEnv = process.env): string | null {
  const pfad = readSetting('PLAYER_WEB_PFAD', env) ?? resolve(process.cwd(), '../player-web/dist');
  return existsSync(resolve(pfad, 'index.html')) ? pfad : null;
}

/**
 * Manifest for a screen of the group in the given format. Performances and exceptions come
 * from the plan of the group for the whole window of the time travel (8 weeks), not only the
 * days a real manifest carries. Null if the group is not visible.
 */
export async function vorschauManifest(
  c: PoolClient,
  gruppeId: string,
  format: Format,
): Promise<Manifest | null> {
  const { heute, ende } = fenster();
  const gp = await gruppenPlan(c, gruppeId, heute, ende);
  if (!gp) return null;
  // Row Level Security limits the stock to the areas of the person.
  const bestand = await bestandLaden(c as unknown as Pool);
  bestand.notfaelle = [];
  bestand.updates = [];
  const g = await c.query<{
    abschalt_von: string | null;
    abschalt_bis: string | null;
    abschalt_wochenende: boolean;
    abschalt_verlaengern: boolean;
    anzeigegruppen: string[];
    layout: BildschirmZeile['layout'];
    layout_seite: BildschirmZeile['layout_seite'];
    layout_fuss: string[];
  }>(
    `SELECT to_char(abschalt_von, 'HH24:MI') AS abschalt_von,
            to_char(abschalt_bis, 'HH24:MI') AS abschalt_bis,
            abschalt_wochenende, abschalt_verlaengern, anzeigegruppen,
            layout, layout_seite, layout_fuss
       FROM gruppen WHERE id = $1`,
    [gruppeId],
  );
  const z = g.rows[0]!;
  const bildschirm: BildschirmZeile = {
    id: gruppeId,
    bereich_id: gp.gruppe.bereich_id,
    standort_id: gruppeId,
    nummer: 0,
    name: 'Vorschau',
    ausrichtung: format,
    drehung: 0,
    aufloesung: '1920x1080',
    gruppe_id: gruppeId,
    ...z,
    einlass_minuten: gp.gruppe.einlass_minuten,
    player_version: 'infobildschirme-agent/dev',
    update_ring: 2,
  };
  const m: Manifest = {
    ...manifestFuer(bildschirm, bestand),
    vorstellungen: (gp.plan.vorstellungen ?? []).slice(0, 500),
    einlass_minuten: gp.gruppe.einlass_minuten,
  };
  const ausnahmen = (gp.plan.ausnahmen ?? []).slice(0, 200);
  if (ausnahmen.length > 0) m.ausnahmen = ausnahmen;
  else delete m.ausnahmen;
  return manifestPruefen(m);
}

/**
 * Manifest that plays one playlist all day (preview in the assistant, spec 7.2). Template
 * slides get the performances of the display groups of all groups of the area.
 */
export async function playlistManifest(
  c: PoolClient,
  playlistId: string,
  format: Format,
): Promise<Manifest | null> {
  const p = await c.query<{ bereich_id: string; anzeigegruppen: string[] | null }>(
    `SELECT p.bereich_id,
            (SELECT array_agg(DISTINCT x) FROM gruppen g, unnest(g.anzeigegruppen) x
              WHERE g.bereich_id = p.bereich_id) AS anzeigegruppen
       FROM playlists p WHERE p.id = $1`,
    [playlistId],
  );
  const zeile = p.rows[0];
  if (!zeile) return null;
  const eintrag: EintragZeile = {
    id: playlistId,
    gruppe_id: playlistId,
    playlist_id: playlistId,
    art: 'standard',
    modus: 'fest',
    tage: [1, 2, 3, 4, 5, 6, 7],
    von: '00:00',
    bis: '24:00',
    datum: null,
    gueltig_ab: null,
    gueltig_bis: null,
  };
  const bestand = await bestandLaden(c as unknown as Pool, { eintraege: [eintrag] });
  bestand.notfaelle = [];
  bestand.updates = [];
  bestand.ausnahmen = [];
  const bildschirm: BildschirmZeile = {
    id: playlistId,
    bereich_id: zeile.bereich_id,
    standort_id: playlistId,
    nummer: 0,
    name: 'Vorschau',
    ausrichtung: format,
    drehung: 0,
    aufloesung: '1920x1080',
    gruppe_id: playlistId,
    abschalt_von: null,
    abschalt_bis: null,
    abschalt_wochenende: false,
    abschalt_verlaengern: false,
    anzeigegruppen: zeile.anzeigegruppen ?? [],
    einlass_minuten: 60,
    player_version: 'infobildschirme-agent/dev',
    update_ring: 2,
  };
  return manifestPruefen(manifestFuer(bildschirm, bestand));
}
