// „Ansicht als …“ (from 0.65.0): the IT sees the app read-only from the point of view of
// another account or of a role. The view belongs to the IT's session; access, navigation and
// Row Level Security are computed from the target's roles, every change is refused.
import type { Pool } from 'pg';
import { writeAudit } from '../audit.ts';
import { sha256 } from './crypto.ts';
import { loadRollen } from './access.ts';
import { isRolle, ROLLEN_NAMEN, type RollenZuweisung } from './rights.ts';

/** Longest view in minutes (decision 12/2026). */
export const ANSICHT_MINUTEN = 30;

export const NUR_LESEN =
  'In dieser Ansicht wird nichts gespeichert. Beende sie oben, um zu ändern.';

/** Paths that stay allowed while viewing: ending the view, logging out, area switch. */
export const ANSICHT_ERLAUBT = ['/ansicht/beenden', '/abmelden', '/bereich'];

export interface Ansicht {
  /** Name shown in the bar: account name or „Rolle …“. */
  name: string;
  quelle: 'konto' | 'rolle';
  rollen: RollenZuweisung[];
  /** SSO accounts: roles as of the last login. */
  letzteAnmeldung: Date | null;
  bis: Date;
}

export class AnsichtFehler extends Error {}

interface Zeile {
  benutzer: string | null;
  anzeigename: string | null;
  art: string | null;
  letzte_anmeldung: Date | null;
  rollen: unknown;
  bis: Date | null;
}

function rollenAusJson(roh: unknown): RollenZuweisung[] {
  if (!Array.isArray(roh)) return [];
  return roh.flatMap((r) => {
    const x = r as Partial<RollenZuweisung>;
    return isRolle(x?.rolle)
      ? [{ rolle: x.rolle, bereich_id: x.bereich_id ?? null, standort_id: x.standort_id ?? null }]
      : [];
  });
}

/** The active view of a session, or null; an expired one is removed. */
export async function ansichtLaden(pool: Pool, token: string): Promise<Ansicht | null> {
  const hash = sha256(token);
  const { rows } = await pool.query<Zeile>(
    `SELECT s.ansicht_benutzer AS benutzer, b.anzeigename, b.art, b.letzte_anmeldung,
            s.ansicht_rollen AS rollen, s.ansicht_bis AS bis
       FROM sitzungen s LEFT JOIN benutzer b ON b.id = s.ansicht_benutzer
      WHERE s.token_hash = $1 AND s.ansicht_bis IS NOT NULL`,
    [hash],
  );
  const z = rows[0];
  if (!z) return null;
  if (!z.bis || z.bis.getTime() <= Date.now() || (!z.benutzer && !z.rollen)) {
    await leeren(pool, hash);
    return null;
  }
  if (z.benutzer) {
    const rollen = await loadRollen(pool, z.benutzer);
    if (rollen.some((r) => r.rolle === 'verwaltung')) {
      // the account became IT in the meantime: such views are not allowed
      await leeren(pool, hash);
      return null;
    }
    return {
      name: z.anzeigename ?? 'Konto',
      quelle: 'konto',
      rollen,
      letzteAnmeldung: z.art === 'sso' ? z.letzte_anmeldung : null,
      bis: z.bis,
    };
  }
  const rollen = rollenAusJson(z.rollen);
  return {
    name: `Rolle ${[...new Set(rollen.map((r) => ROLLEN_NAMEN[r.rolle]))].join(', ')}`,
    quelle: 'rolle',
    rollen,
    letzteAnmeldung: null,
    bis: z.bis,
  };
}

async function leeren(pool: Pool, hash: Buffer): Promise<void> {
  await pool.query(
    `UPDATE sitzungen SET ansicht_benutzer = NULL, ansicht_rollen = NULL, ansicht_bis = NULL
      WHERE token_hash = $1`,
    [hash],
  );
}

type Handelnd = { id: string; anzeigename: string };

/** Starts a view of an account (not of the IT and not of oneself). */
export async function ansichtKonto(
  pool: Pool,
  token: string,
  zielId: string,
  von: Handelnd,
  ip: string | null,
): Promise<void> {
  if (zielId === von.id) throw new AnsichtFehler('Dich selbst siehst du schon so.');
  const b = await pool.query<{ anzeigename: string; aktiv: boolean }>(
    'SELECT anzeigename, aktiv FROM benutzer WHERE id = $1',
    [zielId],
  );
  const ziel = b.rows[0];
  if (!ziel) throw new AnsichtFehler('Dieses Konto gibt es nicht.');
  const rollen = await loadRollen(pool, zielId);
  if (rollen.some((r) => r.rolle === 'verwaltung')) {
    throw new AnsichtFehler('Konten der IT (Rolle Verwaltung) lassen sich nicht so ansehen.');
  }
  if (rollen.length === 0) throw new AnsichtFehler('Dieses Konto hat keine Rolle.');
  await pool.query(
    `UPDATE sitzungen SET ansicht_benutzer = $2, ansicht_rollen = NULL,
            ansicht_bis = now() + make_interval(mins => $3)
      WHERE token_hash = $1`,
    [sha256(token), zielId, ANSICHT_MINUTEN],
  );
  await writeAudit(pool, {
    benutzer: von,
    modul: 'anmeldung',
    aktion: 'ansicht_begonnen',
    objekt: ziel.anzeigename,
    ergebnis: 'ok',
    details: { art: 'konto', rollen: rollen.map((r) => r.rolle) },
    ip,
  });
}

/** Starts a view of roles (also for roles without an account yet); never Verwaltung. */
export async function ansichtRolle(
  pool: Pool,
  token: string,
  rollen: RollenZuweisung[],
  von: Handelnd,
  ip: string | null,
): Promise<void> {
  if (rollen.length === 0) throw new AnsichtFehler('Wähle eine Rolle.');
  if (rollen.some((r) => r.rolle === 'verwaltung')) {
    throw new AnsichtFehler('Die Rolle Verwaltung hast du schon.');
  }
  await pool.query(
    `UPDATE sitzungen SET ansicht_benutzer = NULL, ansicht_rollen = $2::jsonb,
            ansicht_bis = now() + make_interval(mins => $3)
      WHERE token_hash = $1`,
    [sha256(token), JSON.stringify(rollen), ANSICHT_MINUTEN],
  );
  await writeAudit(pool, {
    benutzer: von,
    modul: 'anmeldung',
    aktion: 'ansicht_begonnen',
    objekt: rollen.map((r) => ROLLEN_NAMEN[r.rolle]).join(', '),
    ergebnis: 'ok',
    details: { art: 'rolle', rollen },
    ip,
  });
}

export async function ansichtBeenden(
  pool: Pool,
  token: string,
  von: Handelnd,
  ip: string | null,
): Promise<void> {
  const hash = sha256(token);
  const r = await pool.query(
    `UPDATE sitzungen SET ansicht_benutzer = NULL, ansicht_rollen = NULL, ansicht_bis = NULL
      WHERE token_hash = $1 AND ansicht_bis IS NOT NULL`,
    [hash],
  );
  if (r.rowCount) {
    await writeAudit(pool, {
      benutzer: von,
      modul: 'anmeldung',
      aktion: 'ansicht_beendet',
      ergebnis: 'ok',
      ip,
    });
  }
}

/** Answer to a change while viewing: a failed form action, or 403 for anything else. */
export function nurLesenAntwort(request: Request): Response {
  if (request.headers.get('x-sveltekit-action') === 'true') {
    // devalue form of { fehler: NUR_LESEN }
    const data = JSON.stringify([{ fehler: 1 }, NUR_LESEN]);
    return new Response(JSON.stringify({ type: 'failure', status: 403, data }), {
      headers: { 'content-type': 'application/json' },
    });
  }
  return new Response(JSON.stringify({ fehler: NUR_LESEN }), {
    status: 403,
    headers: { 'content-type': 'application/json' },
  });
}
