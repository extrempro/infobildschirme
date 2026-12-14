import type { PoolClient } from 'pg';
import { writeAudit } from './audit.ts';
import type { Handelnd } from './auth/einladungen.ts';
import { kuerzel } from './bildschirme.ts';

// „Versetzt abspielen“ of a group (spec 9.1): every screen starts at another slide. The order
// of the screens is kept at the group; screens not in it follow by number.

export class WiedergabeFehler extends Error {}

export interface WiedergabeBildschirm {
  id: string;
  kuerzel: string;
  name: string;
}

export interface Wiedergabe {
  versetzt: boolean;
  /** Screens of the group in their order (position = start slide). */
  bildschirme: WiedergabeBildschirm[];
  /**
   * Playlists in the group's schedule with only one slide: there all screens show the same.
   * An automatic focus selection counts as many slides (one per production).
   */
  einzeln: string[];
}

/** Order: by the stored list, the rest by number (same rule as the manifest). */
export function ordnen<T extends { id: string; nummer: number }>(
  bildschirme: readonly T[],
  reihenfolge: readonly string[],
): T[] {
  const platz = (id: string) => {
    const i = reihenfolge.indexOf(id);
    return i < 0 ? Number.MAX_SAFE_INTEGER : i;
  };
  return [...bildschirme].sort((a, b) => platz(a.id) - platz(b.id) || a.nummer - b.nummer);
}

export async function wiedergabeLaden(c: PoolClient, gruppeId: string): Promise<Wiedergabe | null> {
  const g = await c.query<{ versetzt: boolean; reihenfolge: string[] }>(
    'SELECT versetzt, reihenfolge FROM gruppen WHERE id = $1',
    [gruppeId],
  );
  if (!g.rows[0]) return null;
  const b = await c.query<{ id: string; nummer: number; name: string }>(
    `SELECT id, nummer, name FROM bildschirme
      WHERE gruppe_id = $1 AND ausgemustert_am IS NULL ORDER BY nummer`,
    [gruppeId],
  );
  const e = await c.query<{ name: string }>(
    `SELECT DISTINCT p.name FROM zeitplan_eintraege e JOIN playlists p ON p.id = e.playlist_id
      WHERE e.gruppe_id = $1
        AND (SELECT count(*) FROM playlist_folien pf WHERE pf.playlist_id = p.id) = 1
        AND NOT EXISTS (SELECT 1 FROM playlist_folien pf JOIN folien f ON f.id = pf.folie_id
                         WHERE pf.playlist_id = p.id AND f.vorlage = 'auswahl')
      ORDER BY p.name`,
    [gruppeId],
  );
  return {
    einzeln: e.rows.map((r) => r.name),
    versetzt: g.rows[0].versetzt,
    bildschirme: ordnen(b.rows, g.rows[0].reihenfolge).map((x) => ({
      id: x.id,
      kuerzel: kuerzel(x.nummer),
      name: x.name,
    })),
  };
}

export async function wiedergabeSetzen(
  c: PoolClient,
  gruppeId: string,
  versetzt: boolean,
  reihenfolge: readonly string[],
  von: Handelnd,
  ip: string | null,
): Promise<void> {
  const alt = await wiedergabeLaden(c, gruppeId);
  if (!alt) throw new WiedergabeFehler('Diese Gruppe gibt es nicht mehr.');
  const ids = new Set(alt.bildschirme.map((b) => b.id));
  if (new Set(reihenfolge).size !== reihenfolge.length || reihenfolge.some((id) => !ids.has(id))) {
    throw new WiedergabeFehler(
      'Die Bildschirme der Gruppe haben sich geändert. Lade die Seite neu.',
    );
  }
  const g = await c.query<{ name: string; bereich_id: string }>(
    'UPDATE gruppen SET versetzt = $2, reihenfolge = $3 WHERE id = $1 RETURNING name, bereich_id',
    [gruppeId, versetzt, reihenfolge],
  );
  const zeile = g.rows[0];
  if (!zeile) throw new WiedergabeFehler('Diese Gruppe gibt es nicht mehr.');
  const name = (id: string) => alt.bildschirme.find((b) => b.id === id)?.kuerzel ?? id;
  await writeAudit(c, {
    benutzer: von,
    bereichId: zeile.bereich_id,
    modul: 'zeitplaene',
    aktion: 'wiedergabe_geaendert',
    objekt: zeile.name,
    ergebnis: 'ok',
    details: {
      vorher: { versetzt: alt.versetzt, reihenfolge: alt.bildschirme.map((b) => b.kuerzel) },
      nachher: { versetzt, reihenfolge: reihenfolge.map(name) },
    },
    ip,
  });
}
