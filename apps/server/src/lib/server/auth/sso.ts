import type { Pool } from 'pg';
import { writeAudit } from '../audit.ts';
import type { SsoClaims } from './oidc.ts';

export interface SsoLoginResult {
  benutzer: { id: string; anzeigename: string };
  hatRollen: boolean;
}

/**
 * Creates or updates the account of a company login and replaces its group roles.
 * Role changes are written to the audit log with before/after (spec 4.2).
 */
export async function ssoLogin(
  pool: Pool,
  claims: SsoClaims,
  verwaltungGruppe: string | null,
  ip: string | null,
): Promise<SsoLoginResult> {
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    const { rows } = await client.query<{ id: string; aktiv: boolean }>(
      `INSERT INTO benutzer (art, anzeigename, email, oidc_sub, idp_gruppen, letzte_anmeldung)
       VALUES ('sso', $1, $2, $3, $4, now())
       ON CONFLICT (oidc_sub) WHERE oidc_sub IS NOT NULL
       DO UPDATE SET anzeigename = EXCLUDED.anzeigename, email = EXCLUDED.email,
                     idp_gruppen = EXCLUDED.idp_gruppen, letzte_anmeldung = now()
       RETURNING id, aktiv`,
      [claims.anzeigename, claims.email, claims.sub, claims.gruppen],
    );
    const row = rows[0]!;
    const benutzer = { id: row.id, anzeigename: claims.anzeigename };

    const sync = await client.query<{ r: { vorher: unknown[]; nachher: unknown[] } }>(
      'SELECT sso_rollen_abgleichen($1, $2, $3) AS r',
      [row.id, claims.gruppen, verwaltungGruppe],
    );
    const { vorher, nachher } = sync.rows[0]!.r;
    if (JSON.stringify(vorher) !== JSON.stringify(nachher)) {
      await writeAudit(client, {
        benutzer,
        modul: 'benutzer',
        aktion: 'rollen_geaendert',
        objekt: row.id,
        ergebnis: 'ok',
        details: { quelle: 'sso', vorher, nachher },
        ip,
      });
    }
    await client.query('COMMIT');
    return { benutzer, hatRollen: row.aktiv && nachher.length > 0 };
  } catch (err) {
    await client.query('ROLLBACK').catch(() => undefined);
    throw err;
  } finally {
    client.release();
  }
}
