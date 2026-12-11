// Page „Inhalte › Vorlagen“ (spec 7.4, decision 12/2026): play every template through with the
// real player UI – per production, in a group's view or of a whole area. Nothing is stored;
// the preview manifest holds exactly one template slide.
import type { Manifest } from '@infobildschirme/manifest';
import { manifestPruefen } from '@infobildschirme/manifest';
import type { Pool, PoolClient } from 'pg';
import { z } from 'zod';
import {
  auswahlFolien,
  bestandLaden,
  darstellungBestand,
  manifestFuer,
  MONAT_TAGE,
  SPIELPLAN_TAGE,
  spielplanLaden,
  type BildschirmZeile,
  type EintragZeile,
} from './manifest/bauen.ts';
import { TERMINE_ALLE } from './vorlagen.ts';
import type { Format } from './vorschau.ts';

/** What the frame shows: one "Fokus" slide of a production or the list of today. */
export const konfigSchema = z.discriminatedUnion('v', [
  z.strictObject({
    v: z.literal('fokus'),
    p: z.uuid(),
    t: z.int().refine((n) => (n >= 0 && n <= 5) || n === TERMINE_ALLE),
    b: z.boolean(),
    s: z.boolean(),
  }),
  z.strictObject({
    v: z.literal('heute'),
    o: z.string().min(1).max(200).nullable(),
  }),
  z.strictObject({ v: z.literal('monat') }),
]);
export type Konfig = z.infer<typeof konfigSchema>;

/** Settings as one path segment of the frame address (base64url of the JSON). */
export function konfigText(k: Konfig): string {
  return Buffer.from(JSON.stringify(k), 'utf8').toString('base64url');
}

export function konfigLesen(text: string): Konfig | null {
  if (text.length > 600 || !/^[A-Za-z0-9_-]+$/.test(text)) return null;
  try {
    const r = konfigSchema.safeParse(JSON.parse(Buffer.from(text, 'base64url').toString('utf8')));
    return r.success ? r.data : null;
  } catch {
    return null;
  }
}

/** Whose view: a group (its display groups) or a whole area (those of all its groups). */
export interface Ziel {
  id: string;
  name: string;
  bereich_id: string;
  bereich: string;
  art: 'gruppe' | 'bereich';
  anzeigegruppen: string[];
}

/** Areas and groups the person sees (RLS), areas first. */
export async function vorschauZiele(c: PoolClient, bereiche: readonly string[]): Promise<Ziel[]> {
  const r = await c.query<Ziel>(
    `SELECT b.id, 'Alle Gruppen' AS name, b.id AS bereich_id, b.name AS bereich, 'bereich' AS art,
            coalesce((SELECT array_agg(DISTINCT x ORDER BY x) FROM gruppen g, unnest(g.anzeigegruppen) x
                        WHERE g.bereich_id = b.id), '{}') AS anzeigegruppen, 0 AS sortierung
       FROM bereiche b WHERE b.id = ANY ($1::uuid[])
     UNION ALL
     SELECT g.id, g.name, g.bereich_id, b.name, 'gruppe', g.anzeigegruppen, 1
       FROM gruppen g JOIN bereiche b ON b.id = g.bereich_id
      WHERE g.bereich_id = ANY ($1::uuid[])
      ORDER BY bereich, sortierung, name`,
    [bereiche],
  );
  return r.rows.map(({ id, name, bereich_id, bereich, art, anzeigegruppen }) => ({
    id,
    name,
    bereich_id,
    bereich,
    art,
    anzeigegruppen,
  }));
}

/** A production to page through, with what is noticeable in its data. */
export interface Blatt {
  id: string;
  titel: string;
  untertitel: string | null;
  /** Next performance this view shows (ISO); null = none. */
  naechste: string | null;
  hinweise: string[];
}

interface BlattZeile {
  id: string;
  titel: string;
  untertitel: string | null;
  naechste: Date | null;
  bild: boolean;
  nachweis: boolean;
}

async function blaetter(c: PoolClient, ids: string[] | null, ag: string[]): Promise<Blatt[]> {
  const r = await c.query<BlattZeile>(
    `SELECT p.id, p.titel, p.untertitel,
            (SELECT min(t.beginn) FROM spielplan_termine t
              WHERE t.produktion_id = p.id AND t.beginn > now() AND t.anzeigegruppen && $2::text[]) AS naechste,
            EXISTS (SELECT 1 FROM spielplan_bilder b WHERE b.produktion_id = p.id AND b.status = 'ok') AS bild,
            coalesce(p.bildnachweis, '') <> '' AS nachweis
       FROM spielplan_produktionen p
      WHERE p.aktiv AND ($1::uuid[] IS NULL OR p.id = ANY ($1::uuid[]))
        AND EXISTS (SELECT 1 FROM spielplan_termine t WHERE t.produktion_id = p.id AND t.beginn > now())`,
    [ids, ag],
  );
  return r.rows.map((p) => ({
    id: p.id,
    titel: p.titel,
    untertitel: p.untertitel,
    naechste: p.naechste?.toISOString() ?? null,
    hinweise: [
      ...(p.bild ? [] : ['Kein Bild aus der API']),
      ...(p.bild && !p.nachweis ? ['Kein Bildnachweis'] : []),
      ...(p.naechste ? [] : ['Keine Termine in dieser Ansicht (Anzeigegruppen)']),
    ],
  }));
}

/**
 * „Produktion im Fokus“: every production with upcoming performances, those of this view
 * first in the order of their next performance, then the others by title.
 */
export async function fokusBlaetter(c: PoolClient, ziel: Ziel): Promise<Blatt[]> {
  const liste = await blaetter(c, null, ziel.anzeigegruppen);
  return liste.sort(
    (x, y) =>
      (x.naechste ?? '9999').localeCompare(y.naechste ?? '9999') ||
      x.titel.localeCompare(y.titel, 'de'),
  );
}

/** „Produktionen im Fokus (automatisch)“: what the selection picks in this view, in order. */
export async function auswahlBlaetter(
  c: PoolClient,
  ziel: Ziel,
  einstellungen: Record<string, unknown>,
): Promise<Blatt[]> {
  const sp = await spielplanLaden(c as unknown as Pool, [], true);
  const folien = auswahlFolien(
    {
      playlist_id: ziel.id,
      position: 0,
      id: ziel.id,
      vorlage: 'auswahl',
      dauer_ms: 12_000,
      einstellungen,
    },
    sp,
    ziel.anzeigegruppen,
  );
  const ids = folien.flatMap((f) => (f.vorlage === 'fokus' ? [f.produktion] : []));
  if (ids.length === 0) return [];
  const nach = new Map((await blaetter(c, ids, ziel.anzeigegruppen)).map((b) => [b.id, b]));
  return ids.flatMap((id) => nach.get(id) ?? []);
}

/**
 * Manifest with the one template slide of `k`, seen from the group or area `zielId` in the
 * format. Null when the person does not see the group or area.
 */
export async function vorlagenManifest(
  c: PoolClient,
  zielId: string,
  format: Format,
  k: Konfig,
): Promise<Manifest | null> {
  const z = await c.query<{ bereich_id: string; anzeigegruppen: string[] }>(
    `SELECT bereich_id, anzeigegruppen FROM gruppen WHERE id = $1
     UNION ALL
     SELECT b.id, coalesce((SELECT array_agg(DISTINCT x) FROM gruppen g, unnest(g.anzeigegruppen) x
                             WHERE g.bereich_id = b.id), '{}')
       FROM bereiche b WHERE b.id = $1 AND b.id = ANY (app_bereiche())`,
    [zielId],
  );
  const ziel = z.rows[0];
  if (!ziel) return null;
  const eintrag: EintragZeile = {
    id: zielId,
    gruppe_id: zielId,
    playlist_id: zielId,
    art: 'standard',
    modus: 'fest',
    tage: [1, 2, 3, 4, 5, 6, 7],
    von: '00:00',
    bis: '24:00',
    datum: null,
    gueltig_ab: null,
    gueltig_bis: null,
  };
  const pool = c as unknown as Pool;
  const bestand = await bestandLaden(pool, { eintraege: [eintrag] });
  bestand.notfaelle = [];
  bestand.updates = [];
  bestand.ausnahmen = [];
  bestand.playlists = [{ id: zielId, name: 'Vorschau', ausrichtung: 'beides' }];
  bestand.folien = [];
  bestand.vorlagen = [
    {
      playlist_id: zielId,
      position: 0,
      id: zielId,
      vorlage: k.v,
      // One slide stays on screen; the page pages through. The month turns its pages.
      dauer_ms: k.v === 'monat' ? 12_000 : 3_600_000,
      einstellungen:
        k.v === 'fokus'
          ? { produktion: k.p, termine: k.t, bild: k.b, besetzung: k.s, leer: 'zeigen' }
          : k.v === 'heute'
            ? { spielstaette: k.o, leer: 'hinweis' }
            : { leer: 'hinweis' },
    },
  ];
  bestand.spielplan = await spielplanLaden(
    pool,
    k.v === 'fokus' ? [k.p] : [],
    false,
    k.v === 'monat' ? MONAT_TAGE : SPIELPLAN_TAGE,
  );
  bestand.darstellung = await darstellungBestand(pool);
  const bildschirm: BildschirmZeile = {
    id: zielId,
    bereich_id: ziel.bereich_id,
    standort_id: zielId,
    nummer: 0,
    name: 'Vorschau',
    ausrichtung: format,
    drehung: 0,
    aufloesung: '1920x1080',
    gruppe_id: zielId,
    abschalt_von: null,
    abschalt_bis: null,
    abschalt_wochenende: false,
    abschalt_verlaengern: false,
    anzeigegruppen: ziel.anzeigegruppen,
    einlass_minuten: 60,
    player_version: 'infobildschirme-agent/dev',
    update_ring: 2,
  };
  return manifestPruefen(manifestFuer(bildschirm, bestand));
}
