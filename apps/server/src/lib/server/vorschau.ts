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
  darstellungBestand,
  manifestFuer,
  spielplanLaden,
  SPIELPLAN_TAGE,
  VORSTELLUNG_OHNE_ENDE_STUNDEN,
  type BildschirmZeile,
  type EintragZeile,
} from './manifest/bauen.ts';
import { seitenLadenFuer, seitenProduktionen, type SeitenBestand } from './manifest/seiten.ts';
import { wegweiserLaden } from './manifest/wegweiser.ts';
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
  }>(
    `SELECT to_char(abschalt_von, 'HH24:MI') AS abschalt_von,
            to_char(abschalt_bis, 'HH24:MI') AS abschalt_bis,
            abschalt_wochenende, abschalt_verlaengern, anzeigegruppen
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

/** What a page preview shows: a saved page or a draft of the editor. */
export interface SeiteStand {
  bereich_id: string;
  raster: SeitenBestand['seiten'][number]['raster'];
  zonen: unknown;
  dauer_ms: number;
}

/**
 * Manifest that shows one page all day (preview on the page editor, from 0.54.0): the saved
 * state of the page, with the performances of the display groups of all groups of its area.
 */
export async function seiteManifest(
  c: PoolClient,
  seiteId: string,
  format: Format,
): Promise<Manifest | null> {
  const r = await c.query<SeiteStand>(
    'SELECT s.bereich_id, s.raster, s.zonen, s.dauer_ms FROM seiten s WHERE s.id = $1',
    [seiteId],
  );
  const z = r.rows[0];
  return z ? seiteManifestAus(c, seiteId, z, format) : null;
}

/** The same for any state of a page, e.g. a draft that is not saved (from 0.55.0). */
export async function seiteManifestAus(
  c: PoolClient,
  seiteId: string,
  z: SeiteStand,
  format: Format,
): Promise<Manifest> {
  const g = await c.query<{ anzeigegruppen: string[] | null }>(
    `SELECT array_agg(DISTINCT x) AS anzeigegruppen FROM gruppen g, unnest(g.anzeigegruppen) x
      WHERE g.bereich_id = $1`,
    [z.bereich_id],
  );
  const anzeigegruppen = g.rows[0]?.anzeigegruppen ?? [];
  const pool = c as unknown as Pool;
  const eintrag: EintragZeile = {
    id: seiteId,
    gruppe_id: seiteId,
    playlist_id: seiteId,
    art: 'standard',
    modus: 'fest',
    tage: [1, 2, 3, 4, 5, 6, 7],
    von: '00:00',
    bis: '24:00',
    datum: null,
    gueltig_ab: null,
    gueltig_bis: null,
  };
  const bestand = await bestandLaden(pool, { eintraege: [eintrag] });
  bestand.notfaelle = [];
  bestand.updates = [];
  bestand.ausnahmen = [];
  bestand.playlists = [{ id: seiteId, name: 'Vorschau', ausrichtung: 'beides' }];
  // media of the zones and premieres as for a real screen
  const voll = await seitenLadenFuer(pool, [
    {
      playlist_id: seiteId,
      position: 0,
      id: seiteId,
      raster: z.raster,
      zonen: z.zonen,
      dauer_ms: z.dauer_ms,
    },
  ]);
  bestand.seiten = voll;
  bestand.spielplan = await spielplanLaden(pool, seitenProduktionen(voll));
  bestand.darstellung = await darstellungBestand(pool);
  const bildschirm: BildschirmZeile = {
    id: seiteId,
    bereich_id: z.bereich_id,
    standort_id: seiteId,
    nummer: 0,
    name: 'Vorschau',
    ausrichtung: format,
    drehung: 0,
    aufloesung: '1920x1080',
    gruppe_id: seiteId,
    abschalt_von: null,
    abschalt_bis: null,
    abschalt_wochenende: false,
    abschalt_verlaengern: false,
    anzeigegruppen,
    einlass_minuten: 60,
    player_version: 'infobildschirme-agent/dev',
    update_ring: 2,
  };
  return manifestPruefen(manifestFuer(bildschirm, bestand));
}

/**
 * Preview of a wayfinding view (from 0.57.0): as on a screen of its area, for all screens
 * (`bildschirmId` null) or with the differences of one screen. Without shutdown time.
 */
export async function wegweiserManifest(
  c: PoolClient,
  wegweiserId: string,
  bildschirmId: string | null,
  format: Format,
): Promise<Manifest | null> {
  const w = await c.query<{ bereich_id: string }>(
    'SELECT bereich_id FROM wegweiser WHERE id = $1',
    [wegweiserId],
  );
  if (!w.rows[0]) return null;
  const pool = c as unknown as Pool;
  const bestand = await bestandLaden(pool, { eintraege: [] });
  bestand.notfaelle = [];
  bestand.updates = [];
  bestand.ausnahmen = [];
  bestand.playlists = [];
  bestand.wegweiser = await wegweiserLaden(
    pool,
    [wegweiserId],
    SPIELPLAN_TAGE,
    VORSTELLUNG_OHNE_ENDE_STUNDEN,
  );
  bestand.darstellung = await darstellungBestand(pool);
  const id = bildschirmId ?? wegweiserId;
  const bildschirm: BildschirmZeile = {
    id,
    bereich_id: w.rows[0].bereich_id,
    standort_id: id,
    nummer: 0,
    name: 'Vorschau',
    ausrichtung: format,
    drehung: 0,
    aufloesung: '1920x1080',
    gruppe_id: id,
    abschalt_von: null,
    abschalt_bis: null,
    abschalt_wochenende: false,
    abschalt_verlaengern: false,
    anzeigegruppen: [],
    einlass_minuten: 60,
    player_version: 'infobildschirme-agent/dev',
    update_ring: 2,
    wegweiser_id: wegweiserId,
  };
  return manifestPruefen(manifestFuer(bildschirm, bestand));
}
