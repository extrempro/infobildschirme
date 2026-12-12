import type { Pool } from 'pg';
import { computeAccess, type Bereich, type RollenZuweisung, type Zugriff } from './rights.ts';

/** All areas, read via a definer function (the table itself is behind RLS). */
export async function loadBereiche(pool: Pool): Promise<Bereich[]> {
  const { rows } = await pool.query<Bereich>(
    'SELECT id, kuerzel, name, funktionen FROM bereiche_liste()',
  );
  return rows;
}

/** Roles are read on every request so that changes apply immediately (spec 4.2). */
export async function loadRollen(pool: Pool, benutzerId: string): Promise<RollenZuweisung[]> {
  const { rows } = await pool.query<RollenZuweisung>(
    'SELECT rolle, bereich_id, standort_id FROM benutzer_rollen($1)',
    [benutzerId],
  );
  return rows;
}

export async function loadAccess(
  pool: Pool,
  benutzerId: string,
  auswahl: string | null,
): Promise<Zugriff> {
  const [rollen, bereiche] = await Promise.all([loadRollen(pool, benutzerId), loadBereiche(pool)]);
  return computeAccess(rollen, bereiche, auswahl);
}
