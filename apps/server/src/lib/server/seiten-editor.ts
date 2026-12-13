// What the page editor needs to choose from (from 0.55.0): media of the areas, productions,
// venues, sections, grids with the places of their zones, blocks.
import type { PoolClient } from 'pg';
import { listMedien, medienKuerzel } from './inhalte.ts';
import {
  BAUSTEIN_TEXT,
  BAUSTEINE,
  SEITEN_RASTER,
  RASTER_TEXT,
  RASTER_ZONEN,
  rasterLagen,
  ZONEN_TEXT,
} from './seiten.ts';
import { produktionenFuerVorlage, sparten, spielstaetten } from './spielplan/lesen.ts';
import { playerWebPfad } from './vorschau.ts';

export async function editorDaten(c: PoolClient, bereiche: string[]) {
  const medien = (await listMedien(c)).filter(
    (m) => m.status === 'fertig' && bereiche.includes(m.bereich_id),
  );
  return {
    medien: medien.map((m) => ({
      id: m.id,
      bereich_id: m.bereich_id,
      name: `${m.name} (${medienKuerzel(m.nummer)}, ${m.art === 'video' ? 'Video' : 'Bild'})`,
    })),
    produktionen: (await produktionenFuerVorlage(c)).map((p) => ({
      id: p.id,
      name: p.untertitel ? `${p.titel} – ${p.untertitel}` : p.titel,
    })),
    spielstaetten: await spielstaetten(c),
    sparten: await sparten(c),
    raster: SEITEN_RASTER.map((r) => ({ wert: r, text: RASTER_TEXT[r] })),
    rasterZonen: RASTER_ZONEN as Record<string, readonly string[]>,
    rasterLagen: rasterLagen(),
    zonenText: ZONEN_TEXT,
    bausteine: BAUSTEINE.map((b) => ({ wert: b, text: BAUSTEIN_TEXT[b] })),
    vorschau: playerWebPfad() !== null,
  };
}
