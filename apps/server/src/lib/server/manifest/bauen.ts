// Builds the manifest of every active screen (spec 6.5, 6.7). Runs in the worker with the
// jobs role, which reads all areas. A manifest gets a new version only when its content
// changes; the database then notifies the gateway (trigger manifest_melden).
import { hinweisSchema } from '../hinweise.ts';
import { texteLesen } from '../fussleisten.ts';
import type { Funktion } from '../auth/rights.ts';
import { createHash } from 'node:crypto';
import {
  seiteAlleTermine,
  seiteBilder,
  seiteBrauchtSpielplan,
  seiteFolie,
  seitenLaden,
  seitenProduktionen,
  type SeitenBestand,
} from './seiten.ts';
import {
  wegweiserAbschaltung,
  wegweiserFuer,
  wegweiserLaden,
  type WegweiserBestand,
} from './wegweiser.ts';
import {
  FUSS_INHALTE,
  FUSS_TAKTE,
  kampagnenPlaetze,
  kanonisch,
  letzterTag,
  manifestPruefen,
  MANIFEST_SCHEMA,
  TERMINE_MAX,
  type Datei,
  type Darstellung as ManifestDarstellung,
  LAYOUT_VOLLBILD,
  type FokusFolie,
  type FussInhalt,
  type Fussleiste,
  type Folie,
  type ManifestKampagne,
  type Manifest,
  type Playlist,
  type Spielplan,
  type VorlageFolie,
} from '@infobildschirme/manifest';
import type { Wochentag } from '@infobildschirme/schedule';
import type { Pool } from 'pg';
import { kuerzel } from '../bildschirme.ts';
import { darstellungLaden, STANDARD_FARBE } from '../darstellung.ts';
import type { Signierer } from './signatur.ts';
import { freigabenLaden, zielFuer, type Freigabe } from '../update/verteilen.ts';

export const ZEITZONE = 'Europe/Berlin';

export interface BildschirmZeile {
  id: string;
  bereich_id: string;
  standort_id: string;
  nummer: number;
  name: string;
  ausrichtung: 'quer' | 'hoch';
  drehung: number;
  aufloesung: string;
  gruppe_id: string;
  abschalt_von: string | null;
  abschalt_bis: string | null;
  abschalt_wochenende: boolean;
  abschalt_verlaengern: boolean;
  /** Venues whose performances extend the shutdown time (from 0.73.0; empty = none). */
  abschalt_spielstaetten: string[];
  /** Admission in minutes before a performance (setting of the area). */
  einlass_minuten: number;
  /** Version reported by the active player („infobildschirme-agent/0.12.0“); null = none yet. */
  player_version: string | null;
  /** Ring for image updates (0 staging, 1 pilot, 2 all). */
  update_ring: number;
  /** Wayfinding view shown all the time (from 0.57.0); null = playlists by schedule. */
  wegweiser_id?: string | null;
}

export interface EintragZeile {
  id: string;
  gruppe_id: string;
  playlist_id: string;
  art: 'standard' | 'sonder';
  modus: 'fest' | 'spielplan';
  tage: number[] | null;
  von: string | null;
  bis: string | null;
  datum: string | null;
  gueltig_ab: string | null;
  gueltig_bis: string | null;
  /** Entries „Bei Vorstellung“: venues that count (from 0.73.0; empty = none). */
  spielstaetten?: string[];
}

/** Performance for entries „aus dem Spielplan“; end = start + 3 hours without one. */
export interface VorstellungZeile {
  beginn: string;
  ende: string;
  spielstaette: string | null;
}

interface FolieZeile {
  playlist_id: string;
  position: number;
  id: string;
  art: 'bild' | 'video';
  dauer_ms: number | null;
  art_variante: 'quer' | 'hoch';
  sha256: string;
  mime: string;
  groesse: string;
  datei_dauer_ms: number | null;
}

interface PlaylistZeile {
  id: string;
  name: string;
  ausrichtung: 'quer' | 'hoch' | 'beides';
  /** Area of the playlist (from 0.61.0); missing = the screen's area. */
  bereich_id?: string;
  /** Places of its foot strip (from 0.88.0); null = none. */
  fuss_plaetze?: unknown;
  /** Texts of the foot strip (from 0.89.0) */
  fuss_aufteilung?: string | null;
  fuss_texte?: unknown;
  fuss_takt_s?: number | null;
  fuss_lauftext?: boolean | null;
}

type Plaetze = [FussInhalt, FussInhalt, FussInhalt];

/**
 * The foot strip of a playlist for this player; null when there is none or it is broken (then
 * the playlist plays without). Players before 0.89.0 get only the places, without texts.
 */
export function fussFuer(p: PlaylistZeile, mitTexten: boolean): Fussleiste | null {
  const roh = p.fuss_plaetze;
  if (
    !Array.isArray(roh) ||
    roh.length !== 3 ||
    !roh.every((x) => (FUSS_INHALTE as readonly unknown[]).includes(x))
  ) {
    return null;
  }
  const plaetze = roh as Plaetze;
  const ganz = p.fuss_aufteilung === 'ganz';
  if (!mitTexten) {
    const alt: Plaetze = ganz
      ? ['leer', 'leer', 'uhr']
      : (plaetze.map((x) => (x === 'text' ? 'leer' : x)) as Plaetze);
    return alt.some((x) => x !== 'leer') ? { plaetze: alt } : null;
  }
  const texte = texteLesen(p.fuss_texte);
  const sichtbar = ganz
    ? texte.length > 0
    : plaetze.some((x) => x !== 'leer' && (x !== 'text' || texte.length > 0)) ||
      texte.some((t) => t.wichtig);
  if (!sichtbar) return null;
  const takt = (FUSS_TAKTE as readonly number[]).includes(p.fuss_takt_s ?? 0)
    ? (p.fuss_takt_s as Fussleiste['takt_s'])
    : 10;
  return {
    plaetze,
    ...(ganz ? { aufteilung: 'ganz' as const } : {}),
    ...(texte.length ? { texte, takt_s: takt } : {}),
    ...(p.fuss_lauftext ? { lauftext: true as const } : {}),
  };
}

/** Another area sharing a screen (from 0.61.0). */
export interface MitnutzungBestand {
  id: string;
  bildschirm_id: string;
  bereich_id: string;
  playlist_id: string;
  tage: number[];
  von: string;
  bis: string;
  haeufigkeit: 2 | 3 | 5;
}

interface VorlageZeile {
  playlist_id: string;
  position: number;
  id: string;
  vorlage: 'fokus' | 'heute' | 'auswahl' | 'monat' | 'hinweis';
  dauer_ms: number;
  einstellungen: Record<string, unknown>;
}

interface ProduktionZeile {
  id: string;
  titel: string;
  untertitel: string | null;
  sparte: string | null;
  leitung: { rolle?: unknown; namen?: unknown }[];
  besetzung: { rolle?: unknown; namen?: unknown }[];
  bild_quer: Datei | null;
  bild_hoch: Datei | null;
  bildnachweis: string | null;
  bild_alt: string | null;
  /** Series and „Störer“ of the next performance that has one (spec 7.4). */
  reihe: string | null;
  stoerer: string | null;
}

interface TerminZeile {
  id: string;
  produktion: string;
  beginn: string;
  ende: string | null;
  spielstaette: string | null;
  kartenstatus: string | null;
  hinweis: string | null;
  terminart: string | null;
  /** Day of the performance counted from today (0 = today, Europe/Berlin). */
  tag: number;
  /** For the „Monatsspielplan“ (from 0.40.0) */
  sparte?: string | null;
  reihe?: string | null;
  werbezeile?: string | null;
  preis_min?: string | null;
  preis_max?: string | null;
  einfuehrung?: string | null;
  einfuehrung_art?: 'Einführung' | 'Familieneinführung' | null;
}

export interface SpielplanBestand {
  stand: string | null;
  produktionen: ProduktionZeile[];
  termine: TerminZeile[];
}

export interface NotfallZeile {
  id: string;
  bereich_id: string;
  ziel_art: 'bereich' | 'standort' | 'gruppe';
  standort_id: string | null;
  gruppe_id: string | null;
  text: string;
  ausgeloest_am: Date;
}

/** Published campaign with what the manifests need (spec 7.5). */
export interface KampagneZeile {
  id: string;
  nummer: number;
  produktion_id: string;
  gruppen: string[];
  haeufigkeit: number;
  tageszeit: 'ganztags' | 'ab16' | 'vor_vorstellung';
  aktiv_ab: string;
  start: string;
  ende: string | null;
  rechte_bis: string | null;
  letzte_vorstellung: string | null;
  hochformat: 'datei' | 'ausschnitt' | 'fokus' | 'keins';
  einblendung: 'termine' | 'text' | 'keine';
  einblendung_text: string | null;
  kartenstatus: boolean;
  /** Files of the material: landscape, portrait cut of it, own portrait file. */
  quer: KampagnenDatei | null;
  quer_hoch: KampagnenDatei | null;
  hoch: KampagnenDatei | null;
  termine: { beginn: string; terminart: string | null; kartenstatus: string | null }[];
}

export interface KampagnenDatei extends Datei {
  art: 'bild' | 'video';
  dauer_ms: number | null;
}

/** Display time of a campaign poster and of its "Fokus" slide (decision 12/2026). */
export const KAMPAGNE_BILD_MS = 10_000;
export const KAMPAGNE_FOKUS_MS = 12_000;

export interface Bestand {
  bildschirme: BildschirmZeile[];
  eintraege: EintragZeile[];
  playlists: PlaylistZeile[];
  folien: FolieZeile[];
  vorlagen: VorlageZeile[];
  spielplan: SpielplanBestand | null;
  /** Released image updates (spec 6.6); empty without. */
  updates: Freigabe[];
  /** Active emergencies (spec 10); missing = none. */
  notfaelle?: NotfallZeile[];
  /** Performances from yesterday on (spec 9.1); missing = none. */
  vorstellungen?: VorstellungZeile[];
  /** Exceptions from yesterday for the next days (spec 6.7, 9.1); missing = none. */
  ausnahmen?: AusnahmeZeile[];
  /** Look of the templates (Verwaltung › Darstellung); missing = defaults. */
  darstellung?: DarstellungBestand;
  /** Published campaigns (spec 7.5); missing = none. */
  kampagnen?: KampagneZeile[];
  /** Slides „Seite“ (from 0.54.0); missing = none. */
  seiten?: SeitenBestand;
  /** Wayfinding views of the screens (from 0.57.0); missing = none. */
  wegweiser?: WegweiserBestand;
  /** Functions switched on per area (from 0.61.0); missing = all functions everywhere. */
  funktionen?: Record<string, readonly string[]>;
  /** Other areas sharing screens (from 0.61.0); missing = none. */
  mitnutzung?: MitnutzungBestand[];
}

export interface DarstellungBestand {
  farben: string[];
  kopf: ManifestDarstellung['kopf'];
  fuss: string | null;
  qr?: boolean;
  schriften: { titel: Datei | null; text: Datei | null };
  /** Converted logo (WebP) from Verwaltung › Darstellung */
  logo?: Datei | null;
  /** Colour of important foot texts (from 0.89.0) */
  wichtig?: string | null;
}

export interface AusnahmeZeile {
  id: string;
  bereich_id: string;
  /** Null = whole area. */
  gruppe_id: string | null;
  von: string;
  bis: string;
  wirkung: 'wochenplan' | 'rueckfall' | 'aus';
}

/** Exceptions in the manifest: those that touch the next days (spec 6.7). */
export const AUSNAHMEN_TAGE = 60;
const MAX_AUSNAHMEN = 200;

/** End of a performance when the API gives none (decision 12/2026). */
export const VORSTELLUNG_OHNE_ENDE_STUNDEN = 3;
/** Most performances in one manifest. */
const MAX_VORSTELLUNGEN = 500;

/** Days of performances in the snapshot (spec 6.7). */
export const SPIELPLAN_TAGE = 30;
/** With a „Monatsspielplan“: to the end of the next month in the last week of a month. */
export const MONAT_TAGE = 62;

/**
 * Loads everything the manifests need. `nur.eintraege` replaces the schedule (preview of one
 * playlist in the assistant): then only their playlists and slides are loaded.
 */
export async function bestandLaden(
  pool: Pool,
  nur?: { eintraege: EintragZeile[] },
): Promise<Bestand> {
  const bildschirme = await pool.query<BildschirmZeile>(
    `SELECT b.id, b.bereich_id, b.standort_id, b.nummer, b.name, b.ausrichtung, b.drehung, b.aufloesung, b.gruppe_id,
            to_char(g.abschalt_von, 'HH24:MI') AS abschalt_von,
            to_char(g.abschalt_bis, 'HH24:MI') AS abschalt_bis,
            g.abschalt_wochenende, g.abschalt_verlaengern, g.abschalt_spielstaetten,
            p.version AS player_version, b.update_ring, be.einlass_minuten, b.wegweiser_id
       FROM bildschirme b JOIN gruppen g ON g.id = b.gruppe_id
       JOIN bereiche be ON be.id = b.bereich_id
       LEFT JOIN player p ON p.bildschirm_id = b.id AND p.gesperrt_am IS NULL AND p.ersetzt_am IS NULL
      WHERE b.ausgemustert_am IS NULL
      ORDER BY b.nummer`,
  );
  const eintraege = nur
    ? { rows: nur.eintraege }
    : await pool.query<EintragZeile>(
        `SELECT id, gruppe_id, playlist_id, art, modus, tage::int[] AS tage,
            to_char(von, 'HH24:MI') AS von, to_char(bis, 'HH24:MI') AS bis, datum::text AS datum,
            gueltig_ab::text AS gueltig_ab, gueltig_bis::text AS gueltig_bis, spielstaetten
       FROM zeitplan_eintraege
      WHERE (gueltig_bis IS NULL OR gueltig_bis >= (now() AT TIME ZONE '${ZEITZONE}')::date - 1)
        AND (datum IS NULL OR datum >= (now() AT TIME ZONE '${ZEITZONE}')::date - 1)
      ORDER BY gruppe_id, datum NULLS FIRST, von NULLS FIRST, id`,
      );
  // Other areas sharing a screen (from 0.61.0); archived areas no longer run as guests.
  const mitnutzung = nur
    ? { rows: [] as MitnutzungBestand[] }
    : await pool.query<MitnutzungBestand>(
        `SELECT m.id, m.bildschirm_id, m.bereich_id, m.playlist_id, m.tage::int[] AS tage,
                to_char(m.von, 'HH24:MI') AS von,
                CASE WHEN m.bis = '00:00' THEN '24:00' ELSE to_char(m.bis, 'HH24:MI') END AS bis,
                m.haeufigkeit
           FROM bildschirm_mitnutzung m JOIN bereiche x ON x.id = m.bereich_id
          WHERE x.archiviert_am IS NULL ORDER BY m.bildschirm_id, m.von, m.id`,
      );
  const ids = [
    ...new Set([
      ...eintraege.rows.map((e) => e.playlist_id),
      ...mitnutzung.rows.map((m) => m.playlist_id),
    ]),
  ];
  const playlists = await pool.query<PlaylistZeile>(
    `SELECT p.id, p.name, p.ausrichtung, p.bereich_id, f.plaetze AS fuss_plaetze,
            f.aufteilung AS fuss_aufteilung, f.texte AS fuss_texte, f.takt_s AS fuss_takt_s,
            f.lauftext AS fuss_lauftext
       FROM playlists p LEFT JOIN fussleisten f ON f.id = p.fussleiste_id
      WHERE p.id = ANY ($1::uuid[]) ORDER BY p.id`,
    [ids],
  );
  const funktionen = Object.fromEntries(
    (
      await pool.query<{ id: string; funktionen: string[] }>(
        'SELECT id, funktionen FROM bereiche WHERE archiviert_am IS NULL',
      )
    ).rows.map((x) => [x.id, x.funktionen]),
  );
  const folien = await pool.query<FolieZeile>(
    `SELECT pf.playlist_id, pf.position, f.id, f.art, f.dauer_ms, v.art AS art_variante, v.sha256, d.mime,
            d.groesse::text AS groesse, d.dauer_ms AS datei_dauer_ms
       FROM playlist_folien pf
       JOIN folien f ON f.id = pf.folie_id
       -- from 0.85.0: media past „nutzbar bis“ are left out (spec 17)
       JOIN medien m ON m.id = f.medium_id
            AND (m.nutzbar_bis IS NULL OR m.nutzbar_bis >= (now() AT TIME ZONE '${ZEITZONE}')::date)
       JOIN medien_varianten v ON v.medium_id = f.medium_id AND v.art IN ('quer', 'hoch')
       JOIN dateien d ON d.sha256 = v.sha256
      WHERE pf.playlist_id = ANY ($1::uuid[])
      ORDER BY pf.playlist_id, pf.position, v.art`,
    [ids],
  );
  const vorlagen = await pool.query<VorlageZeile>(
    `SELECT pf.playlist_id, pf.position, f.id, f.vorlage, f.dauer_ms, f.einstellungen
       FROM playlist_folien pf JOIN folien f ON f.id = pf.folie_id
      WHERE pf.playlist_id = ANY ($1::uuid[]) AND f.art = 'vorlage'
      ORDER BY pf.playlist_id, pf.position`,
    [ids],
  );
  const kampagnen = nur ? [] : await kampagnenLaden(pool);
  const seiten = await seitenLaden(pool, ids);
  const wegweiserIds = [
    ...new Set(bildschirme.rows.flatMap((b) => (b.wegweiser_id ? [b.wegweiser_id] : []))),
  ];
  const wegweiser = await wegweiserLaden(
    pool,
    wegweiserIds,
    SPIELPLAN_TAGE,
    VORSTELLUNG_OHNE_ENDE_STUNDEN,
  );
  return {
    wegweiser,
    funktionen,
    mitnutzung: mitnutzung.rows,
    bildschirme: bildschirme.rows,
    eintraege: eintraege.rows,
    playlists: playlists.rows,
    folien: folien.rows,
    vorlagen: vorlagen.rows,
    kampagnen,
    spielplan:
      vorlagen.rows.length > 0 || kampagnen.length > 0 || seiten.seiten.length > 0
        ? await spielplanLaden(
            pool,
            [
              ...vorlagen.rows.flatMap((v) =>
                v.vorlage === 'fokus' && typeof v.einstellungen.produktion === 'string'
                  ? [v.einstellungen.produktion]
                  : [],
              ),
              ...kampagnen.filter((k) => k.hochformat === 'fokus').map((k) => k.produktion_id),
              ...seitenProduktionen(seiten),
            ],
            vorlagen.rows.some((v) => v.vorlage === 'auswahl'),
            vorlagen.rows.some((v) => v.vorlage === 'monat') ? MONAT_TAGE : SPIELPLAN_TAGE,
          )
        : null,
    // the foot strips need address, logo and the colour of important texts too (0.88.0)
    darstellung:
      playlists.rows.some((p) => p.fuss_plaetze != null) ||
      vorlagen.rows.length > 0 ||
      kampagnen.some((k) => k.hochformat === 'fokus') ||
      seiten.seiten.length > 0 ||
      wegweiserIds.length > 0
        ? await darstellungBestand(pool)
        : undefined,
    seiten,
    updates: [],
    notfaelle: (
      await pool.query<NotfallZeile>(
        `SELECT id, bereich_id, ziel_art, standort_id, gruppe_id, text, ausgeloest_am
           FROM notfaelle WHERE beendet_am IS NULL ORDER BY ausgeloest_am DESC, id`,
      )
    ).rows,
    ausnahmen: (
      await pool.query<AusnahmeZeile>(
        `SELECT id, bereich_id, gruppe_id, von::text AS von, bis::text AS bis, wirkung
           FROM zeitplan_ausnahmen
          WHERE bis >= (now() AT TIME ZONE '${ZEITZONE}')::date - 1
            AND von <= (now() AT TIME ZONE '${ZEITZONE}')::date + $1::int
          ORDER BY von, id`,
        [AUSNAHMEN_TAGE],
      )
    ).rows,
    vorstellungen:
      eintraege.rows.some((e) => e.modus === 'spielplan') ||
      bildschirme.rows.some((b) => b.abschalt_verlaengern) ||
      wegweiser.wegweiser.some((w) => w.abschalt_modus === 'eigen' && w.abschalt_verlaengern)
        ? await vorstellungenLaden(pool)
        : [],
  };
}

const UTC_ISO = `'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"'`;

/** Published campaigns whose production is still in the Spielplan, with files and dates. */
export async function kampagnenLaden(pool: Pool): Promise<KampagneZeile[]> {
  const r = await pool.query<KampagneZeile>(
    `SELECT k.id, k.nummer, k.produktion_id, k.gruppen::text[] AS gruppen, k.haeufigkeit, k.tageszeit,
            to_char(coalesce(k.aktiv_ab, k.veroeffentlicht_am) AT TIME ZONE 'UTC', ${UTC_ISO}) AS aktiv_ab,
            to_char(k.start, 'YYYY-MM-DD') AS start, to_char(k.ende, 'YYYY-MM-DD') AS ende,
            to_char(k.rechte_bis, 'YYYY-MM-DD') AS rechte_bis,
            (SELECT to_char(max(t.beginn AT TIME ZONE '${ZEITZONE}'), 'YYYY-MM-DD')
               FROM spielplan_termine t WHERE t.produktion_id = k.produktion_id AND t.beginn > now())
              AS letzte_vorstellung,
            k.hochformat, k.einblendung, k.einblendung_text, k.kartenstatus,
            (SELECT json_build_object('sha256', d.sha256, 'groesse', d.groesse, 'mime', d.mime,
                                      'art', m.art, 'dauer_ms', d.dauer_ms)
               FROM medien m JOIN medien_varianten v ON v.medium_id = m.id AND v.art = 'quer'
               JOIN dateien d ON d.sha256 = v.sha256
              WHERE m.id = k.quer_medium_id AND m.status = 'fertig'
                AND (m.nutzbar_bis IS NULL OR m.nutzbar_bis >= (now() AT TIME ZONE '${ZEITZONE}')::date)) AS quer,
            (SELECT json_build_object('sha256', d.sha256, 'groesse', d.groesse, 'mime', d.mime,
                                      'art', m.art, 'dauer_ms', d.dauer_ms)
               FROM medien m JOIN medien_varianten v ON v.medium_id = m.id AND v.art = 'hoch'
               JOIN dateien d ON d.sha256 = v.sha256
              WHERE m.id = k.quer_medium_id AND m.status = 'fertig'
                AND (m.nutzbar_bis IS NULL OR m.nutzbar_bis >= (now() AT TIME ZONE '${ZEITZONE}')::date)) AS quer_hoch,
            (SELECT json_build_object('sha256', d.sha256, 'groesse', d.groesse, 'mime', d.mime,
                                      'art', m.art, 'dauer_ms', d.dauer_ms)
               FROM medien m JOIN medien_varianten v ON v.medium_id = m.id AND v.art = 'hoch'
               JOIN dateien d ON d.sha256 = v.sha256
              WHERE m.id = k.hoch_medium_id AND m.status = 'fertig'
                AND (m.nutzbar_bis IS NULL OR m.nutzbar_bis >= (now() AT TIME ZONE '${ZEITZONE}')::date)) AS hoch,
            coalesce((SELECT json_agg(json_build_object(
                                'beginn', to_char(t.beginn AT TIME ZONE 'UTC', ${UTC_ISO}),
                                'terminart', t.terminart, 'kartenstatus', t.kartenstatus)
                              ORDER BY t.beginn, t.auff_nr)
                        FROM (SELECT * FROM spielplan_termine t
                               WHERE t.produktion_id = k.produktion_id AND t.beginn > now()
                               ORDER BY t.beginn, t.auff_nr LIMIT $1) t), '[]') AS termine
       FROM kampagnen k JOIN spielplan_produktionen p ON p.id = k.produktion_id AND p.aktiv
      WHERE k.status = 'veroeffentlicht'
      ORDER BY k.nummer`,
    [TERMINE_MAX],
  );
  const datei = (d: KampagnenDatei | null): KampagnenDatei | null =>
    d ? { ...d, groesse: Number(d.groesse) } : null;
  return r.rows.map((k) => ({
    ...k,
    quer: datei(k.quer),
    quer_hoch: datei(k.quer_hoch),
    hoch: datei(k.hoch),
  }));
}

/**
 * Performances from yesterday (a performance may run past midnight) for the snapshot days;
 * without an end the server assumes 3 hours (decision 12/2026).
 */
async function vorstellungenLaden(pool: Pool): Promise<VorstellungZeile[]> {
  const r = await pool.query<VorstellungZeile>(
    `SELECT to_char(t.beginn AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"') AS beginn,
            to_char(coalesce(t.ende, t.beginn + make_interval(hours => $2)) AT TIME ZONE 'UTC',
                    'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"') AS ende,
            t.spielstaette
       FROM spielplan_termine t JOIN spielplan_produktionen p ON p.id = t.produktion_id
      WHERE p.aktiv
        AND t.beginn >= (date_trunc('day', now() AT TIME ZONE '${ZEITZONE}') AT TIME ZONE '${ZEITZONE}')
                        - interval '1 day'
        AND t.beginn < (date_trunc('day', now() AT TIME ZONE '${ZEITZONE}') AT TIME ZONE '${ZEITZONE}')
                       + make_interval(days => $1)
      ORDER BY t.beginn, t.auff_nr`,
    [SPIELPLAN_TAGE, VORSTELLUNG_OHNE_ENDE_STUNDEN],
  );
  return r.rows;
}

export async function darstellungBestand(pool: Pool): Promise<DarstellungBestand> {
  const d = await darstellungLaden(pool);
  const shas = [d.schriften.titel, d.schriften.text, d.logo?.datei].filter((x): x is string => !!x);
  const r = await pool.query<{ sha256: string; groesse: string; mime: string }>(
    `SELECT sha256, groesse::text AS groesse, mime FROM dateien
      WHERE sha256 = ANY ($1::text[]) AND mime IN ('font/woff2', 'image/webp')`,
    [shas],
  );
  const datei = (
    sha: string | null | undefined,
    mime: Datei['mime'] = 'font/woff2',
  ): Datei | null => {
    const z = r.rows.find((x) => x.sha256 === sha && x.mime === mime);
    return z ? { sha256: z.sha256, groesse: Number(z.groesse), mime } : null;
  };
  return {
    farben: d.farben.length > 0 ? d.farben : [STANDARD_FARBE],
    kopf: d.kopf,
    fuss: d.fuss,
    qr: d.qr,
    schriften: { titel: datei(d.schriften.titel), text: datei(d.schriften.text) },
    logo: datei(d.logo?.datei, 'image/webp'),
    wichtig: d.wichtig,
  };
}

/**
 * Performances of the snapshot window (from today, SPIELPLAN_TAGE days) and, for productions
 * on a "Fokus" slide, all upcoming ones (at most TERMINE_MAX each, decision 12/2026). With an
 * automatic selection (`auswahl`), all upcoming ones of every production playing in the
 * window, because the selection happens per screen; spielplanFuer keeps only those it needs.
 */
export async function spielplanLaden(
  pool: Pool,
  fokus: string[] = [],
  auswahl = false,
  tage = SPIELPLAN_TAGE,
): Promise<SpielplanBestand> {
  const stand = await pool.query<{ zeit: Date | null }>(
    `SELECT max(zeit) AS zeit FROM api_abrufe
      WHERE ergebnis = 'ok' AND coalesce(neu, 0) + coalesce(geaendert, 0) + coalesce(entfernt, 0) > 0`,
  );
  const termine = await pool.query<TerminZeile>(
    `SELECT t.auff_nr AS id, t.produktion_id AS produktion,
            to_char(t.beginn AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"') AS beginn,
            to_char(t.ende AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"') AS ende,
            t.spielstaette, t.kartenstatus, t.hinweis, t.terminart, t.tag,
            t.sparte, t.reihe, t.werbezeile, t.preis_min::text AS preis_min, t.preis_max::text AS preis_max,
            to_char(t.einfuehrung AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"') AS einfuehrung,
            t.einfuehrung_art
       FROM (SELECT t.*, row_number() OVER (PARTITION BY t.produktion_id ORDER BY t.beginn, t.auff_nr) AS nr,
                    ((t.beginn AT TIME ZONE '${ZEITZONE}')::date
                      - (now() AT TIME ZONE '${ZEITZONE}')::date) AS tag
               FROM spielplan_termine t
              WHERE t.beginn >= (date_trunc('day', now() AT TIME ZONE '${ZEITZONE}') AT TIME ZONE '${ZEITZONE}')) t
       JOIN spielplan_produktionen p ON p.id = t.produktion_id
      WHERE p.aktiv
        AND (t.tag < $1
             OR (t.produktion_id::text = ANY ($2::text[]) AND t.nr <= $3)
             OR ($4 AND t.nr <= $3 AND EXISTS (
                   SELECT 1 FROM spielplan_termine w
                    WHERE w.produktion_id = t.produktion_id
                      AND w.beginn >= (date_trunc('day', now() AT TIME ZONE '${ZEITZONE}') AT TIME ZONE '${ZEITZONE}')
                      AND (w.beginn AT TIME ZONE '${ZEITZONE}')::date
                          < (now() AT TIME ZONE '${ZEITZONE}')::date + $1)))
      ORDER BY t.beginn, t.auff_nr`,
    [Math.max(tage, SPIELPLAN_TAGE), fokus, TERMINE_MAX, auswahl],
  );
  const produktionen = await pool.query<
    Omit<ProduktionZeile, 'bild_quer' | 'bild_hoch'> & {
      quer: string | null;
      quer_groesse: string | null;
      hoch: string | null;
      hoch_groesse: string | null;
    }
  >(
    `SELECT p.id, p.titel, p.untertitel, p.sparte, p.leitung, p.besetzung, p.bildnachweis, p.bild_alt,
            b.quer, dq.groesse::text AS quer_groesse, b.hoch, dh.groesse::text AS hoch_groesse,
            (SELECT t.reihe FROM spielplan_termine t
              WHERE t.produktion_id = p.id AND t.beginn >= now() AND t.reihe IS NOT NULL
              ORDER BY t.beginn, t.auff_nr LIMIT 1) AS reihe,
            coalesce(
              (SELECT t.werbezeile FROM spielplan_termine t
                WHERE t.produktion_id = p.id AND t.beginn >= now() AND t.werbezeile IS NOT NULL
                ORDER BY t.beginn, t.auff_nr LIMIT 1),
              (SELECT t.hinweis FROM spielplan_termine t
                WHERE t.produktion_id = p.id AND t.beginn >= now() AND t.hinweis IS NOT NULL
                ORDER BY t.beginn, t.auff_nr LIMIT 1)) AS stoerer
       FROM spielplan_produktionen p
       LEFT JOIN spielplan_bilder b ON b.produktion_id = p.id AND b.status = 'ok'
       LEFT JOIN dateien dq ON dq.sha256 = b.quer
       LEFT JOIN dateien dh ON dh.sha256 = b.hoch
      WHERE p.aktiv
      ORDER BY p.id`,
  );
  const datei = (sha: string | null, groesse: string | null): Datei | null =>
    sha && groesse ? { sha256: sha, groesse: Number(groesse), mime: 'image/webp' } : null;
  return {
    stand: stand.rows[0]?.zeit?.toISOString() ?? null,
    termine: termine.rows,
    produktionen: produktionen.rows.map((p) => ({
      id: p.id,
      titel: p.titel,
      untertitel: p.untertitel,
      sparte: p.sparte,
      leitung: p.leitung,
      besetzung: p.besetzung,
      bildnachweis: p.bildnachweis,
      bild_alt: p.bild_alt,
      reihe: p.reihe,
      stoerer: p.stoerer,
      bild_quer: datei(p.quer, p.quer_groesse),
      bild_hoch: datei(p.hoch, p.hoch_groesse),
    })),
  };
}

/** Only these ticket states appear on screens (spec 8.2). */
export function kartenstatus(roh: string | null): 'Ausverkauft' | 'Restkarten' | null {
  if (!roh) return null;
  if (/ausverkauft/i.test(roh)) return 'Ausverkauft';
  if (/restkarten|wenige karten/i.test(roh)) return 'Restkarten';
  return null;
}

/** Note at a performance: the API's short note, else a kind other than a plain performance. */
export function terminHinweis(hinweis: string | null, terminart: string | null): string | null {
  if (hinweis) return hinweis;
  if (terminart && !/^vorstellung$/i.test(terminart.trim())) return terminart.trim();
  return null;
}

function leitung(roh: ProduktionZeile['leitung']): Spielplan['produktionen'][number]['leitung'] {
  return roh
    .flatMap((r) => {
      const rolle = typeof r.rolle === 'string' ? r.rolle.trim().slice(0, 120) : '';
      const namen = Array.isArray(r.namen)
        ? r.namen
            .filter((n): n is string => typeof n === 'string' && n.trim() !== '')
            .map((n) => n.trim().slice(0, 200))
            .slice(0, 10)
        : [];
      return rolle && namen.length > 0 ? [{ rolle, namen }] : [];
    })
    .slice(0, 4);
}

/** Cast as one line: names of a role with „ / “, roles with „, “ (as on the printed boards). */
export function besetzungText(roh: ProduktionZeile['besetzung']): string | null {
  const teile: string[] = [];
  for (const r of roh) {
    const namen = Array.isArray(r.namen)
      ? r.namen.filter((n): n is string => typeof n === 'string' && n.trim() !== '')
      : [];
    const teil = namen.map((n) => n.trim()).join(' / ');
    if (teil && !teile.includes(teil)) teile.push(teil);
  }
  if (teile.length === 0) return null;
  const text = `Mit ${teile.join(', ')}`;
  return text.length > 3000 ? `${text.slice(0, 2998).trimEnd()} …` : text;
}

/** Settings of a template slide as stored; invalid ones are skipped (logged by the caller). */
function vorlageFolie(v: VorlageZeile): VorlageFolie | null {
  const e = v.einstellungen;
  if (v.vorlage === 'auswahl') return null;
  if (v.vorlage === 'hinweis') {
    const h = hinweisSchema.safeParse(e);
    if (!h.success) return null;
    return {
      id: v.id,
      art: 'vorlage',
      vorlage: 'hinweis',
      dauer_ms: Math.min(Math.max(v.dauer_ms, 1000), 3_600_000),
      titel: h.data.titel,
      text: h.data.text,
      symbol: h.data.symbol,
      bis: h.data.bis,
      ausrichtung: h.data.ausrichtung,
      senkrecht: h.data.senkrecht,
    };
  }
  if (v.vorlage === 'monat') {
    return {
      id: v.id,
      art: 'vorlage',
      vorlage: 'monat',
      dauer_ms: Math.min(Math.max(v.dauer_ms, 1000), 3_600_000),
      leer: e.leer === 'ueberspringen' ? 'ueberspringen' : 'hinweis',
      ...filterFelder(e),
    };
  }
  const dauer_ms = Math.min(Math.max(v.dauer_ms, 1000), 3_600_000);
  const text = (x: unknown) => (typeof x === 'string' && x.trim() !== '' ? x.trim() : null);
  if (v.vorlage === 'fokus') {
    if (typeof e.produktion !== 'string') return null;
    return {
      id: v.id,
      art: 'vorlage',
      vorlage: 'fokus',
      dauer_ms,
      produktion: e.produktion,
      termine:
        typeof e.termine === 'number'
          ? Math.min(Math.max(Math.trunc(e.termine), 0), TERMINE_MAX)
          : 3,
      besetzung: e.besetzung !== false,
      bild: e.bild !== false,
      leer: e.leer === 'zeigen' ? 'zeigen' : 'ueberspringen',
      titel: text(e.titel),
      untertitel: text(e.untertitel),
      ...filterFelder(e, false),
    };
  }
  return {
    id: v.id,
    art: 'vorlage',
    vorlage: 'heute',
    dauer_ms,
    spielstaette: text(e.spielstaette),
    leer: e.leer === 'ueberspringen' ? 'ueberspringen' : 'hinweis',
  };
}

/** Strings of a stored list setting (venues, divisions); invalid entries dropped. */
export function namenListe(x: unknown): string[] {
  return Array.isArray(x)
    ? [
        ...new Set(
          x
            .filter((y): y is string => typeof y === 'string' && y.trim() !== '')
            .map((y) => y.trim().slice(0, 200)),
        ),
      ].slice(0, 50)
    : [];
}

/** Venues (and divisions) a template slide shows (from 0.73.0); only what is chosen. */
function filterFelder(
  e: Record<string, unknown>,
  mitSparten = true,
): { spielstaetten?: string[]; sparten?: string[] } {
  const orte = namenListe(e.spielstaetten);
  const sparten = mitSparten ? namenListe(e.sparten) : [];
  return {
    ...(orte.length > 0 ? { spielstaetten: orte } : {}),
    ...(sparten.length > 0 ? { sparten } : {}),
  };
}

/** For players before 0.73.0: the slide's own venue and division filters removed. */
function ohneFilter(f: VorlageFolie): VorlageFolie {
  if (f.vorlage === 'heute' || f.vorlage === 'hinweis') return f;
  const alt = { ...f } as VorlageFolie & { spielstaetten?: string[]; sparten?: string[] };
  delete alt.spielstaetten;
  delete alt.sparten;
  return alt;
}

/** For players before 0.28.0: at most 5 dates, no cast. */
function ohneDarstellung(f: VorlageFolie): VorlageFolie {
  if (f.vorlage !== 'fokus') return f;
  const alt: VorlageFolie = { ...f, termine: Math.min(f.termine, 5) };
  delete alt.besetzung;
  return alt;
}

/** Stable UUID of a generated slide (same selection → same manifest). */
function abgeleiteteId(...teile: string[]): string {
  const h = createHash('sha256').update(teile.join('|')).digest('hex');
  const variante = ((parseInt(h[16]!, 16) & 0x3) | 0x8).toString(16);
  return `${h.slice(0, 8)}-${h.slice(8, 12)}-5${h.slice(13, 16)}-${variante}${h.slice(17, 20)}-${h.slice(20, 32)}`;
}

/**
 * Automatic selection (spec 7.4): the next productions this screen shows (its display
 * groups), filtered by venue, division and window, in the order of their next performance;
 * one "Fokus" slide each with the settings of the selection.
 */
export function auswahlFolien(
  v: VorlageZeile,
  sp: SpielplanBestand | null,
  /** Productions with a running campaign in the screen's group (spec 7.5: no doubles). */
  ohne: ReadonlySet<string> = new Set(),
): VorlageFolie[] {
  if (!sp) return [];
  const e = v.einstellungen;
  const texte = (x: unknown) =>
    new Set(Array.isArray(x) ? x.filter((y): y is string => typeof y === 'string') : []);
  const orte = texte(e.spielstaetten);
  const sparten = texte(e.sparten);
  const aus = texte(e.ausschliessen);
  const tage = typeof e.tage === 'number' ? Math.min(Math.max(e.tage, 1), SPIELPLAN_TAGE) : 30;
  const anzahl =
    typeof e.anzahl === 'number' ? Math.min(Math.max(Math.trunc(e.anzahl), 1), 20) : 10;
  const sparteVon = new Map(sp.produktionen.map((p) => [p.id, p.sparte]));
  const gewaehlt: string[] = [];
  // termine are ordered by start: the first match per production is its next performance.
  for (const t of sp.termine) {
    if (gewaehlt.length >= anzahl) break;
    if (t.tag >= tage || gewaehlt.includes(t.produktion) || aus.has(t.produktion)) continue;
    if (ohne.has(t.produktion)) continue;
    if (!sparteVon.has(t.produktion)) continue;
    if (orte.size > 0 && (!t.spielstaette || !orte.has(t.spielstaette))) continue;
    const sparte = sparteVon.get(t.produktion);
    if (sparten.size > 0 && (!sparte || !sparten.has(sparte))) continue;
    gewaehlt.push(t.produktion);
  }
  const dauer_ms = Math.min(Math.max(v.dauer_ms, 1000), 3_600_000);
  return gewaehlt.map((produktion) => ({
    id: abgeleiteteId(v.id, produktion),
    art: 'vorlage',
    vorlage: 'fokus',
    dauer_ms,
    produktion,
    termine:
      typeof e.termine === 'number'
        ? Math.min(Math.max(Math.trunc(e.termine), 0), TERMINE_MAX)
        : TERMINE_MAX,
    besetzung: e.besetzung !== false,
    bild: e.bild !== false,
    leer: 'ueberspringen',
    titel: null,
    untertitel: null,
    ...(orte.size > 0 ? { spielstaetten: [...orte] } : {}),
  }));
}

function aufloesung(text: string, ausrichtung: 'quer' | 'hoch') {
  const [a, b] = text.split('x').map(Number) as [number, number];
  // Stored as the panel's native resolution; portrait screens use it turned.
  const lang = Math.max(a, b);
  const kurz = Math.min(a, b);
  return ausrichtung === 'hoch' ? { breite: kurz, hoehe: lang } : { breite: lang, hoehe: kurz };
}

/**
 * What a player version understands (spec 6.6): parts of the manifest newer players know.
 * An older player rejects a manifest with unknown parts and keeps playing its last state –
 * or, after a restart, only the fallback.
 */
export const AB_VERSION = {
  /** Template slides and the Spielplan snapshot */
  vorlagen: [0, 7, 0],
  /** Rotation of the picture */
  drehung: [0, 8, 0],
  /** Image updates over the gateway */
  update: [0, 12, 0],
  /** Emergency display (spec 10) */
  notfall: [0, 20, 0],
  /** Entries „aus dem Spielplan“, special entries, extended shutdown time (spec 9.1) */
  eintragsarten: [0, 21, 0],
  /** Exceptions (closing days, spec 9.1) */
  ausnahmen: [0, 22, 0],
  /** New "Fokus" layout: look (colours, head, foot, fonts), cast, section, all dates */
  darstellung: [0, 28, 0],
  /** Series and „Störer“ on "Fokus" slides (spec 7.4) */
  reihe: [0, 33, 0],
  /** Campaigns with places in the standard playlists (spec 7.5) */
  kampagnen: [0, 38, 0],
  /** „Monatsspielplan“ with section, price and introduction per performance (spec 7.4) */
  monat: [0, 40, 0],
  /** QR code beside the web address (spec 7.4) */
  qr: [0, 45, 0],
  /** Logo from Verwaltung › Darstellung */
  logo: [0, 51, 0],
  /** Slides „Seite“ with zones (Heute only as the former template before) */
  seiten: [0, 54, 0],
  /** Wayfinding view instead of the playlists (from 0.57.0) */
  wegweiser: [0, 57, 0],
  /** Other areas sharing the screen (from 0.61.0) */
  mitnutzung: [0, 61, 0],
  /** Venues per slide, per entry „Bei Vorstellung“ and for the shutdown time (from 0.73.0) */
  spielstaetten: [0, 73, 0],
  /** Notes of the staff (from 0.76.0) */
  hinweise: [0, 76, 0],
  /** Foot strips under all slides of a playlist (from 0.88.0) */
  fussleisten: [0, 88, 0],
  /** Texts, whole strip and running texts in the foot strip; colour „wichtig“ (from 0.89.0) */
  fusstexte: [0, 89, 0],
  /** Alignment of text zones and notes, arrangement of the foot strip (from 0.86.0) */
  ausrichtung: [0, 86, 0],
} as const satisfies Record<string, readonly [number, number, number]>;

export type Faehigkeiten = Record<keyof typeof AB_VERSION, boolean>;

/**
 * Capabilities from the reported version: none without a report (the gateway sends the first
 * manifest before the hello message updates it), all for a development build without a
 * version number („…/dev“).
 */
export function faehigkeiten(version: string | null): Faehigkeiten {
  const alle = (wert: boolean) =>
    Object.fromEntries(Object.keys(AB_VERSION).map((k) => [k, wert])) as Faehigkeiten;
  if (version === null) return alle(false);
  const m = /(\d+)\.(\d+)\.(\d+)/.exec(version);
  if (!m) return alle(true);
  const v = [Number(m[1]), Number(m[2]), Number(m[3])];
  const mindestens = (ab: readonly number[]) => {
    for (let i = 0; i < 3; i++) if (v[i]! !== ab[i]!) return v[i]! > ab[i]!;
    return true;
  };
  return Object.fromEntries(
    Object.entries(AB_VERSION).map(([k, ab]) => [k, mindestens(ab)]),
  ) as Faehigkeiten;
}

/** What an older player leaves out compared with a current one (spec 6.6). */
export interface VersionHinweis {
  /** Lowest player version that shows everything, e.g. „0.40.0“. */
  ab: string;
  /** Slides not shown (templates, campaigns). */
  folien: number;
  /** Schedule entries left out (entries „aus dem Spielplan“, special entries). */
  eintraege: number;
  /** Shown, but simplified (e.g. „Fokus“ without cast, full screen instead of zones). */
  vereinfacht: boolean;
  /** With the player's version nothing is left to play: only the fallback. */
  leer: boolean;
  /** Slides not shown per playlist id. */
  playlists: Record<string, number>;
}

const ALLE_FAEHIGKEITEN = faehigkeiten('dev');
const STUFEN = [...new Set(Object.values(AB_VERSION).map((v) => v.join('.')))].sort((x, y) => {
  const a = x.split('.').map(Number);
  const b = y.split('.').map(Number);
  return a[0]! - b[0]! || a[1]! - b[1]! || a[2]! - b[2]!;
});

/** Playlists and schedule: the parts a player version can shorten. */
function wiedergabeTeil(m: Manifest): string {
  // a wayfinding view an older player leaves out counts as missing (from 0.57.0)
  return kanonisch({
    zeitplan: m.zeitplan,
    playlists: m.playlists,
    wegweiser: m.wegweiser ?? null,
  });
}

function folienZahl(m: Manifest): number {
  return m.playlists.reduce((s, p) => s + p.folien.length, 0);
}

/**
 * Compares the screen's manifest with the one a current player would get. Null if nothing is
 * missing or the player has not reported its version yet.
 */
export function versionHinweis(
  b: BildschirmZeile,
  bestand: Bestand,
  ist: Manifest = manifestFuer(b, bestand),
): VersionHinweis | null {
  if (b.player_version === null) return null;
  const voll = manifestFuer(b, bestand, ALLE_FAEHIGKEITEN);
  const ziel = wiedergabeTeil(voll);
  if (wiedergabeTeil(ist) === ziel) return null;
  const ab =
    STUFEN.find((v) => wiedergabeTeil(manifestFuer(b, bestand, faehigkeiten(v))) === ziel) ??
    STUFEN[STUFEN.length - 1]!;
  const istZahl = Object.fromEntries(ist.playlists.map((p) => [p.id, p.folien.length]));
  const playlists: Record<string, number> = {};
  for (const p of voll.playlists) {
    const fehlt = p.folien.length - (istZahl[p.id] ?? 0);
    if (fehlt > 0) playlists[p.id] = fehlt;
  }
  const folien = Math.max(folienZahl(voll) - folienZahl(ist), 0);
  const eintraege = Math.max(voll.zeitplan.length - ist.zeitplan.length, 0);
  return {
    ab,
    folien,
    eintraege,
    vereinfacht: folien === 0 && eintraege === 0,
    leer: folienZahl(ist) === 0 && folienZahl(voll) > 0,
    playlists,
  };
}

/** The newest active emergency that targets the screen (area, location or group). */
export function notfallFuer(
  b: Pick<BildschirmZeile, 'bereich_id' | 'standort_id' | 'gruppe_id'>,
  notfaelle: readonly NotfallZeile[],
): NotfallZeile | null {
  return (
    [...notfaelle]
      .sort((x, y) => y.ausgeloest_am.getTime() - x.ausgeloest_am.getTime())
      .find(
        (n) =>
          n.bereich_id === b.bereich_id &&
          (n.ziel_art === 'bereich' ||
            (n.ziel_art === 'standort' && n.standort_id === b.standort_id) ||
            (n.ziel_art === 'gruppe' && n.gruppe_id === b.gruppe_id)),
      ) ?? null
  );
}

/** Manifest of one screen from the loaded data. Slides without a fitting variant are skipped. */
export function manifestFuer(
  bildschirm: BildschirmZeile,
  bestand: Bestand,
  kann: Faehigkeiten = faehigkeiten(bildschirm.player_version),
): Manifest {
  const b: BildschirmZeile = bildschirm;
  // Older players know only fixed entries: the others are left out.
  const eintraege = bestand.eintraege.filter(
    (e) =>
      e.gruppe_id === b.gruppe_id &&
      (kann.eintragsarten || (e.art === 'standard' && e.modus === 'fest')),
  );
  // Functions per area (from 0.61.0): what is switched off is left out, the data stays.
  const kannBereich = (bereichId: string, f: Funktion) =>
    !bestand.funktionen || (bestand.funktionen[bereichId] ?? []).includes(f);
  // Guests on this screen (from 0.61.0): their playlists come along, the player mixes them in.
  const gaeste = kann.mitnutzung
    ? (bestand.mitnutzung ?? []).filter((m) => m.bildschirm_id === b.id)
    : [];
  const ids = new Set([
    ...eintraege.map((e) => e.playlist_id),
    ...gaeste.map((m) => m.playlist_id),
  ]);
  const dateien = new Map<string, Datei>();
  // Campaigns of the group in this orientation (spec 7.5); older players know none.
  const kampagnen =
    kann.kampagnen && kannBereich(b.bereich_id, 'kampagnen')
      ? kampagnenFuer(b, bestand.kampagnen ?? [], bestand.spielplan)
      : [];
  const mitKampagne = new Set(kampagnen.map((k) => k.zeile.produktion_id));
  // Places only in playlists of standard entries; special programmes come first (spec 7.5).
  const standard = new Set(eintraege.filter((e) => e.art === 'standard').map((e) => e.playlist_id));
  const playlists: Playlist[] = bestand.playlists
    .filter((p) => ids.has(p.id))
    .map((p) => {
      const passt = p.ausrichtung === 'beides' || p.ausrichtung === b.ausrichtung;
      const pb = p.bereich_id ?? b.bereich_id;
      const medien: [number, Folie][] = bestand.folien
        .filter((f) => f.playlist_id === p.id && f.art_variante === b.ausrichtung)
        .flatMap((f) => {
          const dauer = f.dauer_ms ?? f.datei_dauer_ms;
          if (!dauer || (f.mime !== 'image/webp' && f.mime !== 'video/mp4')) return [];
          dateien.set(f.sha256, { sha256: f.sha256, groesse: Number(f.groesse), mime: f.mime });
          return [
            [
              f.position,
              {
                id: f.id,
                art: f.art,
                dauer_ms: Math.min(Math.max(dauer, 1000), 3_600_000),
                datei: f.sha256,
              },
            ],
          ];
        });
      // Templates exist in both formats.
      // Older players know no templates: left out (they would be skipped anyway).
      const vorlagen: [number, Folie][] = bestand.vorlagen
        .filter(
          (v) =>
            kann.vorlagen &&
            v.playlist_id === p.id &&
            (v.vorlage === 'heute' ||
              kannBereich(pb, (v.vorlage === 'hinweis' ? 'hinweise' : v.vorlage) as Funktion)),
        )
        .flatMap((v) => {
          // Players before 0.73.0 know no venue filter on a slide (they show all dates).
          const fuer = (f: VorlageFolie) => (kann.spielstaetten ? f : ohneFilter(f));
          if (v.vorlage === 'auswahl') {
            return auswahlFolien(v, bestand.spielplan, mitKampagne).map((f): [number, Folie] => [
              v.position,
              kann.darstellung ? fuer(f) : ohneDarstellung(fuer(f)),
            ]);
          }
          const roh = vorlageFolie(v);
          if (!roh) return [];
          const f = fuer(roh);
          // Older players know no „Monatsspielplan“ and no notes.
          if (f.vorlage === 'monat' && !kann.monat) return [];
          if (f.vorlage === 'hinweis' && !kann.hinweise) return [];
          // Players before 0.86.0 know no alignment of a note (left, as before).
          if (f.vorlage === 'hinweis' && !kann.ausrichtung) {
            const alt = { ...f };
            delete alt.ausrichtung;
            delete alt.senkrecht;
            return [[v.position, alt]];
          }
          // Older players know at most 5 dates and no cast.
          if (f.vorlage === 'fokus' && !kann.darstellung) return [[v.position, ohneDarstellung(f)]];
          return [[v.position, f]];
        });
      // Pages: zones with media in the fitting version and live blocks (from 0.54.0).
      const seiten: [number, Folie][] = (bestand.seiten?.seiten ?? [])
        .filter((z) => z.playlist_id === p.id && kannBereich(pb, 'seiten'))
        .flatMap((z) => {
          const f = seiteFolie(z, bestand.seiten!, b, dateien, kann);
          return f ? [[z.position, f] as [number, Folie]] : [];
        });
      const folien = passt
        ? [...medien, ...vorlagen, ...seiten].sort((x, y) => x[0] - y[0]).map(([, f]) => f)
        : [];
      // Foot strip under all slides (from 0.88.0); older players play without it.
      const fuss = kann.fussleisten ? fussFuer(p, kann.fusstexte) : null;
      return {
        id: p.id,
        name: p.name,
        folien: standard.has(p.id) ? mitKampagnen(p.id, folien, kampagnen) : folien,
        ...(fuss ? { fuss } : {}),
      };
    });
  for (const k of kampagnen) {
    if (k.manifest.inhalt.art !== 'fokus') dateien.set(k.datei!.sha256, k.datei!);
  }
  const spielplan = spielplanFuer(
    b,
    playlists,
    bestand.spielplan,
    dateien,
    kann.darstellung,
    kann.reihe,
    kann.monat,
    kampagnen.flatMap((k) => (k.manifest.inhalt.art === 'fokus' ? [k.manifest.inhalt.folie] : [])),
  );
  // The look comes with template slides; with a logo from the Verwaltung for every
  // player that can show it (also the fallback screen uses it).
  const mitLogo = kann.logo && !!bestand.darstellung?.logo;
  const mitFussAdresse = playlists.some((p) => p.fuss?.plaetze.includes('adresse'));
  const mitWichtig = playlists.some((p) => p.fuss?.texte?.some((t) => t.wichtig));
  const wegweiser =
    kann.wegweiser && b.wegweiser_id && bestand.wegweiser && kannBereich(b.bereich_id, 'wegweiser')
      ? wegweiserFuer(b.wegweiser_id, b.id, bestand.wegweiser)
      : null;
  // A wayfinding view may set its own shutdown time or none (from 0.58.0)
  const eigen =
    wegweiser && b.wegweiser_id && bestand.wegweiser
      ? wegweiserAbschaltung(b.wegweiser_id, bestand.wegweiser)
      : null;
  const ab =
    eigen === 'keine'
      ? { von: null, bis: null, wochenende: false, verlaengern: false, spielstaetten: [] }
      : (eigen ?? {
          von: b.abschalt_von,
          bis: b.abschalt_bis,
          wochenende: b.abschalt_wochenende,
          verlaengern: b.abschalt_verlaengern,
          spielstaetten: b.abschalt_spielstaetten,
        });
  const darstellung =
    kann.darstellung && (spielplan || mitLogo || wegweiser || mitFussAdresse || mitWichtig)
      ? darstellungFuer(bestand.darstellung, dateien, kann.qr, kann.logo, kann.fusstexte)
      : null;
  // Image update (spec 6.6): the highest version released for the screen's ring. The
  // player decides whether it is newer than its own.
  const update = kann.update ? (zielFuer(bestand.updates, b.update_ring)?.umschlag ?? null) : null;
  const notfall = kann.notfall ? notfallFuer(b, bestand.notfaelle ?? []) : null;
  const verlaengern = kann.eintragsarten && ab.verlaengern;
  const ausnahmen = kann.ausnahmen ? ausnahmenFuer(b, bestand.ausnahmen ?? []) : [];
  // Venues whose performances extend the shutdown time: the group's, or those of a wayfinding
  // view with its own time (from 0.73.0).
  const abschaltOrte = verlaengern ? ab.spielstaetten : [];
  const vorstellungen =
    kann.eintragsarten && (verlaengern || eintraege.some((e) => e.modus === 'spielplan'))
      ? vorstellungenFuer(
          eintraege.filter((e) => ids.has(e.playlist_id)),
          abschaltOrte,
          bestand.vorstellungen ?? [],
          kann.spielstaetten,
        )
      : null;
  return {
    schema: MANIFEST_SCHEMA,
    bildschirm: {
      id: b.id,
      kuerzel: kuerzel(b.nummer),
      name: b.name,
      ausrichtung: bildschirm.ausrichtung,
      aufloesung: aufloesung(b.aufloesung, bildschirm.ausrichtung),
      zeitzone: ZEITZONE,
      ...(kann.drehung && (b.drehung === 90 || b.drehung === 180 || b.drehung === 270)
        ? { drehung: b.drehung }
        : {}),
    },
    // Players 0.47.0–0.52.0 require the field (zones per group, removed in 0.53.0).
    layout: LAYOUT_VOLLBILD,
    abschaltzeit:
      ab.von && ab.bis
        ? {
            aus_ab: ab.von,
            an_um: ab.bis,
            wochenende: ab.wochenende,
            ...(verlaengern ? { verlaengern: true } : {}),
            ...(verlaengern && kann.spielstaetten ? { spielstaetten: abschaltOrte } : {}),
          }
        : null,
    zeitplan: eintraege
      .filter((e) => ids.has(e.playlist_id))
      .map((e) => eintragFuer(e, kann.spielstaetten)),
    ...(vorstellungen ? { vorstellungen, einlass_minuten: b.einlass_minuten } : {}),
    ...(ausnahmen.length > 0 ? { ausnahmen } : {}),
    playlists,
    dateien: [...dateien.values()].sort((x, y) => (x.sha256 < y.sha256 ? -1 : 1)),
    ...(spielplan ? { spielplan } : {}),
    ...(darstellung ? { darstellung } : {}),
    ...(kampagnen.length > 0 ? { kampagnen: kampagnen.map((k) => k.manifest) } : {}),
    ...(update ? { update } : {}),
    ...(wegweiser ? { wegweiser } : {}),
    ...(gaeste.length > 0
      ? {
          mitnutzung: gaeste.map((m) => ({
            id: m.id,
            playlist: m.playlist_id,
            tage: m.tage,
            von: m.von,
            bis: m.bis,
            haeufigkeit: m.haeufigkeit,
          })),
        }
      : {}),
    ...(notfall
      ? {
          notfall: {
            id: notfall.id,
            text: notfall.text,
            seit: notfall.ausgeloest_am.toISOString(),
          },
        }
      : {}),
  };
}

interface KampagneFuer {
  zeile: KampagneZeile;
  manifest: ManifestKampagne;
  /** File shown (not for the "Fokus" way) */
  datei: Datei | null;
  dauer_ms: number;
}

/**
 * Campaigns of the screen's group with their content in its orientation: landscape file;
 * portrait as own file, cut from the landscape one, the "Fokus" template, or not at all. A
 * campaign whose file is not ready (still converting) is left out.
 */
export function kampagnenFuer(
  b: Pick<BildschirmZeile, 'gruppe_id' | 'ausrichtung'>,
  alle: readonly KampagneZeile[],
  sp: SpielplanBestand | null,
): KampagneFuer[] {
  const ergebnis: KampagneFuer[] = [];
  for (const k of alle) {
    if (!k.gruppen.includes(b.gruppe_id)) continue;
    let inhalt: ManifestKampagne['inhalt'];
    let datei: KampagnenDatei | null = null;
    let dauer_ms: number;
    if (b.ausrichtung === 'hoch' && k.hochformat === 'fokus') {
      if (!sp?.produktionen.some((p) => p.id === k.produktion_id)) continue;
      const folie: FokusFolie = {
        id: abgeleiteteId(k.id, 'fokus'),
        art: 'vorlage',
        vorlage: 'fokus',
        dauer_ms: KAMPAGNE_FOKUS_MS,
        produktion: k.produktion_id,
        termine: TERMINE_MAX,
        besetzung: true,
        bild: true,
        leer: 'zeigen',
        titel: null,
        untertitel: null,
      };
      inhalt = { art: 'fokus', folie };
      dauer_ms = KAMPAGNE_FOKUS_MS;
    } else {
      if (b.ausrichtung === 'quer') datei = k.quer;
      else if (k.hochformat === 'datei') datei = k.hoch;
      else if (k.hochformat === 'ausschnitt') datei = k.quer_hoch;
      if (!datei || (datei.mime !== 'image/webp' && datei.mime !== 'video/mp4')) continue;
      const video = datei.mime === 'video/mp4';
      if (video && !datei.dauer_ms) continue;
      inhalt = { art: video ? 'video' : 'bild', datei: datei.sha256 };
      dauer_ms = video ? Math.min(Math.max(datei.dauer_ms!, 1000), 3_600_000) : KAMPAGNE_BILD_MS;
    }
    const termine = k.termine.slice(0, TERMINE_MAX).map((t) => ({
      beginn: new Date(t.beginn).toISOString(),
      terminart: t.terminart ? t.terminart.trim().slice(0, 120) || null : null,
      kartenstatus: kartenstatus(t.kartenstatus),
    }));
    ergebnis.push({
      zeile: k,
      datei: datei ? { sha256: datei.sha256, groesse: datei.groesse, mime: datei.mime } : null,
      dauer_ms,
      manifest: {
        id: k.id,
        ab: new Date(k.aktiv_ab).toISOString(),
        von: k.start,
        bis: letzterTag(k.ende, k.letzte_vorstellung, k.rechte_bis),
        tageszeit: k.tageszeit,
        inhalt,
        einblendung:
          k.einblendung === 'text' && k.einblendung_text
            ? { art: 'text', text: k.einblendung_text.slice(0, 60) }
            : k.einblendung === 'termine'
              ? { art: 'termine', kartenstatus: k.kartenstatus }
              : null,
        termine,
      },
    });
  }
  return ergebnis;
}

/** Slides of a standard playlist with the campaign places (every n-th slide, spec 7.5). */
export function mitKampagnen(
  playlistId: string,
  folien: Folie[],
  kampagnen: readonly KampagneFuer[],
): Folie[] {
  if (kampagnen.length === 0 || folien.length === 0) return folien;
  const nach = new Map<number, Folie[]>();
  for (const k of kampagnen) {
    for (const [nr, pos] of kampagnenPlaetze(folien.length, k.zeile.haeufigkeit).entries()) {
      const liste = nach.get(pos) ?? [];
      liste.push({
        id: abgeleiteteId(k.zeile.id, playlistId, String(nr)),
        art: 'kampagne',
        kampagne: k.zeile.id,
        dauer_ms: k.dauer_ms,
      });
      nach.set(pos, liste);
    }
  }
  return folien.flatMap((f, i) => [f, ...(nach.get(i) ?? [])]);
}

/** Manifest entry from a stored row (the database checks which fields an art has). */
function eintragFuer(e: EintragZeile, mitOrten = false): Manifest['zeitplan'][number] {
  if (e.art === 'sonder') {
    return {
      id: e.id,
      art: 'sonder',
      playlist_id: e.playlist_id,
      datum: e.datum!,
      von: e.von!,
      bis: e.bis!,
    };
  }
  if (e.modus === 'spielplan') {
    return {
      id: e.id,
      art: 'standard',
      modus: 'spielplan',
      playlist_id: e.playlist_id,
      tage: e.tage as Wochentag[],
      gueltig_ab: e.gueltig_ab,
      gueltig_bis: e.gueltig_bis,
      ...(mitOrten ? { spielstaetten: e.spielstaetten ?? [] } : {}),
    };
  }
  return {
    id: e.id,
    art: 'standard',
    modus: 'fest',
    playlist_id: e.playlist_id,
    tage: e.tage as Wochentag[],
    von: e.von!,
    bis: e.bis!,
    gueltig_ab: e.gueltig_ab,
    gueltig_bis: e.gueltig_bis,
  };
}

/** Exceptions of the screen's area: for the whole area or its group. */
export function ausnahmenFuer(
  b: Pick<BildschirmZeile, 'bereich_id' | 'gruppe_id'>,
  alle: readonly AusnahmeZeile[],
): NonNullable<Manifest['ausnahmen']> {
  return alle
    .filter(
      (a) => a.bereich_id === b.bereich_id && (a.gruppe_id === null || a.gruppe_id === b.gruppe_id),
    )
    .slice(0, MAX_AUSNAHMEN)
    .map((a) => ({
      id: a.id,
      von: a.von,
      bis: a.bis,
      wirkung: a.wirkung,
      gruppe: a.gruppe_id !== null,
    }));
}

/**
 * Performances for the entries „Bei Vorstellung“ and the extended shutdown time (from 0.73.0:
 * only in the venues they name; none named = none). Players from 0.73.0 get the venue and
 * filter per entry; older ones get the union of all named venues. Same time counts once.
 */
export function vorstellungenFuer(
  eintraege: readonly EintragZeile[],
  abschaltOrte: readonly string[],
  alle: readonly VorstellungZeile[],
  mitOrt = false,
): { beginn: string; ende: string; spielstaette?: string | null }[] {
  const orte = new Set([
    ...eintraege.filter((e) => e.modus === 'spielplan').flatMap((e) => e.spielstaetten ?? []),
    ...abschaltOrte,
  ]);
  const gesehen = new Set<string>();
  const ergebnis: { beginn: string; ende: string; spielstaette?: string | null }[] = [];
  for (const v of alle) {
    if (!v.spielstaette || !orte.has(v.spielstaette)) continue;
    const schluessel = `${v.beginn}|${v.ende}|${mitOrt ? v.spielstaette : ''}`;
    if (gesehen.has(schluessel)) continue;
    gesehen.add(schluessel);
    ergebnis.push({
      beginn: v.beginn,
      ende: v.ende,
      ...(mitOrt ? { spielstaette: v.spielstaette } : {}),
    });
    if (ergebnis.length === MAX_VORSTELLUNGEN) break;
  }
  return ergebnis;
}

/** Look of the template slides: colours, brand lines, fonts, QR code and logo. */
function darstellungFuer(
  d: DarstellungBestand | undefined,
  dateien: Map<string, Datei>,
  qr = false,
  logo = false,
  wichtig = false,
): ManifestDarstellung {
  const schrift = (x: Datei | null | undefined) => {
    if (!x) return null;
    dateien.set(x.sha256, x);
    return x.sha256;
  };
  return {
    farben: d && d.farben.length > 0 ? d.farben : [STANDARD_FARBE],
    kopf: d?.kopf ?? [],
    fuss: d?.fuss ?? null,
    // Older players reject unknown fields: the QR code only from 0.45.0.
    ...(qr && d?.qr && d.fuss ? { qr: true as const } : {}),
    schriften: { titel: schrift(d?.schriften.titel), text: schrift(d?.schriften.text) },
    // Older players reject unknown fields: the logo only from 0.51.0.
    ...(logo && d?.logo ? { logo: schrift(d.logo)! } : {}),
    // Older players reject unknown fields: the colour of important texts only from 0.89.0.
    ...(wichtig && d?.wichtig ? { wichtig: d.wichtig } : {}),
  };
}

/**
 * Snapshot for the template slides of one screen: the performances its slides show (venues and
 * sections per slide, from 0.73.0), the productions they and the "Fokus" slides need, images
 * only where a "Fokus" slide shows them. Null without template slides.
 */
function spielplanFuer(
  b: BildschirmZeile,
  playlists: Playlist[],
  sp: SpielplanBestand | null,
  dateien: Map<string, Datei>,
  neu = false,
  mitReihe = false,
  /** Fields of the „Monatsspielplan“ (from 0.40.0) */
  mitMonat = false,
  /** "Fokus" slides of campaigns (portrait way „Fokus“) */
  zusatz: FokusFolie[] = [],
): Spielplan | null {
  // notes (from 0.76.0) need no programme
  const vorlagen = [
    ...playlists
      .flatMap((p) => p.folien)
      .filter((f): f is VorlageFolie => f.art === 'vorlage' && f.vorlage !== 'hinweis'),
    ...zusatz,
  ] as Exclude<VorlageFolie, { vorlage: 'hinweis' }>[];
  const seiten = playlists.flatMap((p) => p.folien).filter((f) => f.art === 'seite');
  // the next performance in a foot strip needs the dates too (from 0.88.0)
  const fussVorstellung = playlists.some((p) => p.fuss?.plaetze.includes('vorstellung'));
  if (vorlagen.length === 0 && !seiten.some(seiteBrauchtSpielplan) && !fussVorstellung) return null;
  // Performances some slide of this screen shows (from 0.73.0 each slide names its venues
  // and divisions; a page filters per zone in the player, so it takes all).
  const sparteVon = new Map((sp?.produktionen ?? []).map((p) => [p.id, p.sparte]));
  const imFilter = (t: TerminZeile, orte?: string[], sparten?: string[]) =>
    (!orte?.length || (!!t.spielstaette && orte.includes(t.spielstaette))) &&
    (!sparten?.length || sparten.includes(t.sparte ?? sparteVon.get(t.produktion) ?? ''));
  const alle = seiten.some(seiteBrauchtSpielplan) || fussVorstellung;
  const gezeigt = (t: TerminZeile) =>
    alle ||
    vorlagen.some((f) =>
      f.vorlage === 'fokus'
        ? f.produktion === t.produktion && imFilter(t, f.spielstaetten)
        : f.vorlage === 'monat'
          ? imFilter(t, f.spielstaetten, f.sparten)
          : !f.spielstaette || t.spielstaette === f.spielstaette,
    );
  const aufFokus = new Set([
    ...vorlagen.flatMap((f) => (f.vorlage === 'fokus' ? [f.produktion] : [])),
    ...seiten.flatMap(seiteAlleTermine),
  ]);
  // Beyond the window only performances of productions on a "Fokus" slide (all upcoming).
  const fenster = vorlagen.some((f) => f.vorlage === 'monat') ? MONAT_TAGE : SPIELPLAN_TAGE;
  const termine = (sp?.termine ?? []).filter(
    (t) => gezeigt(t) && (t.tag < fenster || aufFokus.has(t.produktion)),
  );
  const mitBild = new Set([
    ...vorlagen.flatMap((f) => (f.vorlage === 'fokus' && f.bild ? [f.produktion] : [])),
    ...seiten.flatMap(seiteBilder),
  ]);
  const noetig = new Set([
    ...termine.map((t) => t.produktion),
    ...vorlagen.flatMap((f) => (f.vorlage === 'fokus' ? [f.produktion] : [])),
    ...seiten.flatMap(seiteAlleTermine),
  ]);
  const produktionen = (sp?.produktionen ?? [])
    .filter((p) => noetig.has(p.id))
    .map((p) => {
      const bild = b.ausrichtung === 'hoch' ? p.bild_hoch : p.bild_quer;
      const zeigen = bild && mitBild.has(p.id);
      if (zeigen) dateien.set(bild.sha256, bild);
      return {
        id: p.id,
        titel: p.titel,
        untertitel: p.untertitel,
        ...(neu ? { sparte: p.sparte, besetzung: besetzungText(p.besetzung) } : {}),
        ...(mitReihe ? { reihe: p.reihe, stoerer: p.stoerer } : {}),
        leitung: leitung(p.leitung),
        bild: zeigen ? { datei: bild.sha256, nachweis: p.bildnachweis, alt: p.bild_alt } : null,
      };
    });
  const bekannt = new Set(produktionen.map((p) => p.id));
  return {
    stand: sp?.stand ?? null,
    produktionen,
    termine: termine
      .filter((t) => bekannt.has(t.produktion))
      .map((t) => ({
        id: t.id,
        produktion: t.produktion,
        beginn: t.beginn,
        ende: t.ende,
        spielstaette: t.spielstaette,
        kartenstatus: kartenstatus(t.kartenstatus),
        hinweis: terminHinweis(t.hinweis, t.terminart),
        ...(mitMonat ? monatFelder(t) : {}),
      })),
  };
}

/** Section as shown („oper“ → „Oper“). */
export function sparteText(roh: string | null | undefined): string | null {
  const t = roh?.trim();
  if (!t) return null;
  return (t.charAt(0).toUpperCase() + t.slice(1)).slice(0, 60);
}

/** Per-performance fields of the „Monatsspielplan“. */
export function monatFelder(t: TerminZeile) {
  const min = t.preis_min ? Number(t.preis_min) : null;
  const max = t.preis_max ? Number(t.preis_max) : null;
  const preis =
    min !== null && max !== null && min > 0 && max >= min
      ? { min, max }
      : min !== null && min > 0
        ? { min, max: min }
        : null;
  return {
    sparte: sparteText(t.sparte),
    oberzeile: t.reihe ?? t.werbezeile ?? terminHinweis(t.hinweis, t.terminart),
    preis,
    einfuehrung:
      t.einfuehrung && t.einfuehrung_art ? { beginn: t.einfuehrung, art: t.einfuehrung_art } : null,
  };
}

export function manifestVersion(inhalt: string): string {
  return createHash('sha256').update(inhalt, 'utf8').digest('hex').slice(0, 32);
}

export interface BauErgebnis {
  bildschirme: number;
  neu: number;
}

/** Builds and stores the manifests of all active screens; returns how many changed. */
export async function manifesteBauen(pool: Pool, signierer: Signierer): Promise<BauErgebnis> {
  const bestand = await bestandLaden(pool);
  bestand.updates = await freigabenLaden(pool, signierer);
  let neu = 0;
  for (const b of bestand.bildschirme) {
    const manifest = manifestPruefen(manifestFuer(b, bestand));
    const inhalt = kanonisch(manifest);
    const version = manifestVersion(inhalt);
    const r = await pool.query(
      `INSERT INTO manifeste (bildschirm_id, version, inhalt, signatur, zertifikat)
       VALUES ($1, $2, $3, $4, $5)
       ON CONFLICT (bildschirm_id) DO UPDATE
         SET version = EXCLUDED.version, inhalt = EXCLUDED.inhalt, signatur = EXCLUDED.signatur,
             zertifikat = EXCLUDED.zertifikat, erstellt_am = now()
         WHERE manifeste.version <> EXCLUDED.version OR manifeste.zertifikat <> EXCLUDED.zertifikat`,
      [b.id, version, inhalt, signierer.signieren(inhalt), signierer.zertifikat],
    );
    neu += r.rowCount ?? 0;
    // What an older player leaves out (only stored, no new manifest for the player).
    const hinweis = versionHinweis(b, bestand, manifest);
    await pool.query(
      `UPDATE manifeste SET version_hinweis = $2
        WHERE bildschirm_id = $1 AND version_hinweis IS DISTINCT FROM $2::jsonb`,
      [b.id, hinweis === null ? null : JSON.stringify(hinweis)],
    );
  }
  return { bildschirme: bestand.bildschirme.length, neu };
}
