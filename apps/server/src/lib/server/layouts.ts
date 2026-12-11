// Layouts and zones per group (spec 7.3): a fixed set, one version each for landscape and
// portrait. Only the IT changes them; the change rebuilds the manifests (trigger on gruppen).
import {
  LAYOUTS,
  SEITE_INHALTE,
  type LayoutArt,
  type SeiteInhalt,
} from '@infobildschirme/manifest';
import type { PoolClient } from 'pg';
import { z } from 'zod';
import { writeAudit } from './audit.ts';

export const FUSS_TEILE = ['uhr', 'vorstellung', 'web', 'logo'] as const;
export type FussTeil = (typeof FUSS_TEILE)[number];

export const LAYOUT_TEXT: Record<LayoutArt, { name: string; text: string }> = {
  vollbild: { name: 'Vollbild', text: 'Nur die Playlist, z. B. am Premierenabend' },
  vollbild_fuss: {
    name: 'Vollbild + Fußleiste',
    text: 'Playlist fast bildschirmfüllend, unten Uhr, nächste Vorstellung, Adresse oder Logo',
  },
  seitenleiste: {
    name: 'Haupt + Seitenleiste',
    text: 'Daneben dauerhaft Infos, z. B. „Heute im Spielplan“',
  },
  geteilt: { name: 'Medien + Infos', text: 'Halb Playlist, halb Infos – gut für Stelen' },
};

export const SEITE_TEXT: Record<SeiteInhalt, string> = {
  heute: 'Heute im Spielplan',
  uhr: 'Uhr und Datum',
  woche: 'Nächste Vorstellungen der Woche',
};

export const FUSS_TEXT: Record<FussTeil, string> = {
  uhr: 'Uhr und Datum',
  vorstellung: 'Nächste Vorstellung heute',
  web: 'Web-Adresse mit QR-Code',
  logo: 'Logo',
};

export class LayoutFehler extends Error {}

export interface LayoutWerte {
  layout: LayoutArt;
  seite: SeiteInhalt;
  fuss: FussTeil[];
}

/** Values from the form; a layout with a foot needs at least one part in it. */
export function layoutAus(form: FormData): LayoutWerte {
  const layout = z.enum(LAYOUTS).safeParse(form.get('layout'));
  if (!layout.success) throw new LayoutFehler('Wähle ein Layout.');
  const seite = z.enum(SEITE_INHALTE).catch('heute').parse(form.get('seite'));
  const fuss = FUSS_TEILE.filter((t) => form.getAll('fuss').includes(t));
  if (layout.data !== 'vollbild' && fuss.length === 0) {
    throw new LayoutFehler('Wähle mindestens einen Inhalt für die Fußleiste.');
  }
  return { layout: layout.data, seite, fuss };
}

export interface LayoutGruppe {
  id: string;
  name: string;
  bereich: string;
  layout: LayoutArt;
  seite: SeiteInhalt;
  fuss: FussTeil[];
  quer: number;
  hoch: number;
}

/** Groups visible in the context, with their layout and how many screens they have. */
export async function listLayoutGruppen(c: PoolClient): Promise<LayoutGruppe[]> {
  const { rows } = await c.query<LayoutGruppe>(
    `SELECT g.id, g.name, be.name AS bereich, g.layout, g.layout_seite AS seite,
            g.layout_fuss AS fuss,
            count(b.id) FILTER (WHERE b.ausrichtung = 'quer')::int AS quer,
            count(b.id) FILTER (WHERE b.ausrichtung = 'hoch')::int AS hoch
       FROM gruppen g JOIN bereiche be ON be.id = g.bereich_id
       LEFT JOIN bildschirme b ON b.gruppe_id = g.id AND b.ausgemustert_am IS NULL
      GROUP BY g.id, be.name
      ORDER BY be.name, g.name`,
  );
  return rows;
}

/** Saves the layout of a group (logged with before and after). */
export async function layoutSetzen(
  c: PoolClient,
  gruppeId: string,
  w: LayoutWerte,
  von: { id: string; anzeigename: string },
  ip: string | null,
): Promise<string> {
  const alt = await c.query<{
    name: string;
    bereich_id: string;
    layout: string;
    seite: string;
    fuss: string[];
  }>(
    `SELECT name, bereich_id, layout, layout_seite AS seite, layout_fuss AS fuss
       FROM gruppen WHERE id = $1`,
    [gruppeId],
  );
  const g = alt.rows[0];
  if (!g) throw new LayoutFehler('Diese Gruppe gibt es nicht mehr.');
  await c.query(
    'UPDATE gruppen SET layout = $2, layout_seite = $3, layout_fuss = $4 WHERE id = $1',
    [gruppeId, w.layout, w.seite, w.fuss],
  );
  await writeAudit(c, {
    benutzer: von,
    bereichId: g.bereich_id,
    modul: 'bildschirme',
    aktion: 'layout_geaendert',
    objekt: g.name,
    ergebnis: 'ok',
    details: {
      vorher: { layout: g.layout, seite: g.seite, fuss: g.fuss },
      nachher: w,
    },
    ip,
  });
  return g.name;
}
