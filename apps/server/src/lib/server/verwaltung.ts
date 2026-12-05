import type { PoolClient } from 'pg';
import { writeAudit } from './audit.ts';
import type { Handelnd } from './auth/einladungen.ts';
import type { Rolle } from './auth/rights.ts';

export interface BenutzerZeile {
  id: string;
  art: 'sso' | 'lokal';
  anzeigename: string;
  email: string | null;
  aktiv: boolean;
  letzte_anmeldung: Date | null;
  gesperrt_bis: Date | null;
  eingerichtet: boolean;
}

export interface Zuweisung {
  id: string;
  benutzer_id: string;
  rolle: Rolle;
  bereich_id: string | null;
  standort_id: string | null;
  quelle: 'sso' | 'einladung' | 'manuell';
}

export async function listBenutzer(c: PoolClient): Promise<BenutzerZeile[]> {
  const { rows } = await c.query<BenutzerZeile>(
    `SELECT id, art, anzeigename, email, aktiv, letzte_anmeldung, gesperrt_bis,
            (art = 'sso' OR passwort_hash IS NOT NULL) AS eingerichtet
       FROM benutzer ORDER BY lower(anzeigename), id`,
  );
  return rows;
}

export async function getBenutzer(c: PoolClient, id: string): Promise<BenutzerZeile | null> {
  const { rows } = await c.query<BenutzerZeile>(
    `SELECT id, art, anzeigename, email, aktiv, letzte_anmeldung, gesperrt_bis,
            (art = 'sso' OR passwort_hash IS NOT NULL) AS eingerichtet
       FROM benutzer WHERE id = $1`,
    [id],
  );
  return rows[0] ?? null;
}

/** All role assignments (needs full access; RLS hides the rest). */
export async function listZuweisungen(c: PoolClient, benutzerId?: string): Promise<Zuweisung[]> {
  const { rows } = await c.query<Zuweisung>(
    `SELECT id, benutzer_id, rolle, bereich_id, standort_id, quelle FROM rollen_zuweisungen
      ${benutzerId ? 'WHERE benutzer_id = $1' : ''} ORDER BY rolle, bereich_id, standort_id`,
    benutzerId ? [benutzerId] : [],
  );
  return rows;
}

export async function listStandorte(c: PoolClient): Promise<{ id: string; name: string }[]> {
  const { rows } = await c.query<{ id: string; name: string }>(
    'SELECT id, name FROM standorte ORDER BY lower(name)',
  );
  return rows;
}

const snapshot = (z: Zuweisung[]) =>
  z.map((r) => ({ rolle: r.rolle, bereich_id: r.bereich_id, standort_id: r.standort_id }));

export class VerwaltungsFehler extends Error {}

/** Adds an area role to a local account (company accounts get roles from groups only). */
export async function addRolle(
  c: PoolClient,
  benutzerId: string,
  rolle: Rolle,
  bereichId: string,
  von: Handelnd,
  ip: string | null,
): Promise<void> {
  const b = await getBenutzer(c, benutzerId);
  if (!b) throw new VerwaltungsFehler('Das Konto gibt es nicht mehr.');
  if (b.art !== 'lokal') {
    throw new VerwaltungsFehler('Firmenkonten erhalten Rollen über SSO-Gruppen.');
  }
  const vorher = await listZuweisungen(c, benutzerId);
  const res = await c.query(
    `INSERT INTO rollen_zuweisungen (benutzer_id, rolle, bereich_id, quelle)
     VALUES ($1, $2, $3, 'manuell') ON CONFLICT DO NOTHING`,
    [benutzerId, rolle, bereichId],
  );
  if (res.rowCount === 0) throw new VerwaltungsFehler('Diese Rolle hat das Konto schon.');
  const nachher = await listZuweisungen(c, benutzerId);
  await writeAudit(c, {
    benutzer: von,
    bereichId,
    modul: 'benutzer',
    aktion: 'rollen_geaendert',
    objekt: benutzerId,
    ergebnis: 'ok',
    details: { vorher: snapshot(vorher), nachher: snapshot(nachher) },
    ip,
  });
}

export async function removeRolle(
  c: PoolClient,
  benutzerId: string,
  zuweisungId: string,
  von: Handelnd,
  ip: string | null,
): Promise<void> {
  const vorher = await listZuweisungen(c, benutzerId);
  const ziel = vorher.find((z) => z.id === zuweisungId);
  if (!ziel) throw new VerwaltungsFehler('Diese Rolle gibt es nicht mehr.');
  if (ziel.quelle === 'sso') {
    throw new VerwaltungsFehler('Rollen aus SSO-Gruppen änderst du über die Gruppen.');
  }
  await c.query('DELETE FROM rollen_zuweisungen WHERE id = $1 AND benutzer_id = $2', [
    zuweisungId,
    benutzerId,
  ]);
  const nachher = await listZuweisungen(c, benutzerId);
  await writeAudit(c, {
    benutzer: von,
    bereichId: ziel.bereich_id,
    modul: 'benutzer',
    aktion: 'rollen_geaendert',
    objekt: benutzerId,
    ergebnis: 'ok',
    details: { vorher: snapshot(vorher), nachher: snapshot(nachher) },
    ip,
  });
}

export interface EinladungsZeile {
  id: string;
  benutzer_id: string;
  art: 'neu' | 'zuruecksetzen';
  anzeigename: string;
  email: string;
  erstellt_am: Date;
  laeuft_ab: Date;
  angenommen_am: Date | null;
  widerrufen_am: Date | null;
}

export type EinladungsStatus = 'offen' | 'angenommen' | 'widerrufen' | 'abgelaufen';

export function einladungsStatus(e: EinladungsZeile, now = new Date()): EinladungsStatus {
  if (e.angenommen_am) return 'angenommen';
  if (e.widerrufen_am) return 'widerrufen';
  if (e.laeuft_ab.getTime() <= now.getTime()) return 'abgelaufen';
  return 'offen';
}

export async function listEinladungen(c: PoolClient): Promise<EinladungsZeile[]> {
  const { rows } = await c.query<EinladungsZeile>(
    `SELECT e.id, e.benutzer_id, e.art, b.anzeigename, b.email, e.erstellt_am, e.laeuft_ab,
            e.angenommen_am, e.widerrufen_am
       FROM einladungen e JOIN benutzer b ON b.id = e.benutzer_id
      ORDER BY e.erstellt_am DESC LIMIT 200`,
  );
  return rows;
}

export interface GruppenZeile {
  id: string;
  gruppe: string;
  rolle: Rolle;
  bereich_id: string | null;
  standort_id: string | null;
}

export async function listGruppen(c: PoolClient): Promise<GruppenZeile[]> {
  const { rows } = await c.query<GruppenZeile>(
    'SELECT id, gruppe, rolle, bereich_id, standort_id FROM sso_gruppen ORDER BY lower(gruppe), rolle',
  );
  return rows;
}

export async function addGruppe(
  c: PoolClient,
  input: { gruppe: string; rolle: Rolle; bereichId: string | null; standortId: string | null },
  von: Handelnd,
  ip: string | null,
): Promise<void> {
  const res = await c.query(
    `INSERT INTO sso_gruppen (gruppe, rolle, bereich_id, standort_id, erstellt_von)
     VALUES ($1, $2, $3, $4, $5) ON CONFLICT DO NOTHING`,
    [input.gruppe, input.rolle, input.bereichId, input.standortId, von.id],
  );
  if (res.rowCount === 0) throw new VerwaltungsFehler('Diese Zuordnung gibt es schon.');
  await writeAudit(c, {
    benutzer: von,
    bereichId: input.bereichId,
    modul: 'benutzer',
    aktion: 'sso_gruppe_hinzugefuegt',
    objekt: input.gruppe,
    ergebnis: 'ok',
    details: { rolle: input.rolle, bereich_id: input.bereichId, standort_id: input.standortId },
    ip,
  });
}

export async function removeGruppe(c: PoolClient, id: string, von: Handelnd, ip: string | null) {
  const { rows } = await c.query<GruppenZeile>(
    'DELETE FROM sso_gruppen WHERE id = $1 RETURNING id, gruppe, rolle, bereich_id, standort_id',
    [id],
  );
  const r = rows[0];
  if (!r) throw new VerwaltungsFehler('Diese Zuordnung gibt es nicht mehr.');
  await writeAudit(c, {
    benutzer: von,
    bereichId: r.bereich_id,
    modul: 'benutzer',
    aktion: 'sso_gruppe_entfernt',
    objekt: r.gruppe,
    ergebnis: 'ok',
    details: { rolle: r.rolle, bereich_id: r.bereich_id, standort_id: r.standort_id },
    ip,
  });
}

/**
 * Applies changed group mappings immediately to all company accounts, based on the groups
 * of their last login. Role changes are written to the audit log per person.
 */
export async function resyncSsoRollen(
  c: PoolClient,
  verwaltungGruppe: string | null,
  von: Handelnd,
  ip: string | null,
): Promise<number> {
  const { rows } = await c.query<{ id: string; r: { vorher: unknown[]; nachher: unknown[] } }>(
    `SELECT id, sso_rollen_abgleichen(id, idp_gruppen, $1) AS r FROM benutzer WHERE art = 'sso'`,
    [verwaltungGruppe],
  );
  let geaendert = 0;
  for (const row of rows) {
    if (JSON.stringify(row.r.vorher) === JSON.stringify(row.r.nachher)) continue;
    geaendert += 1;
    await writeAudit(c, {
      benutzer: von,
      modul: 'benutzer',
      aktion: 'rollen_geaendert',
      objekt: row.id,
      ergebnis: 'ok',
      details: { quelle: 'sso_gruppen', vorher: row.r.vorher, nachher: row.r.nachher },
      ip,
    });
  }
  return geaendert;
}
