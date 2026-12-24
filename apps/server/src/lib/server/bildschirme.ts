import type { PoolClient } from 'pg';
import { writeAudit } from './audit.ts';
import type { Handelnd } from './auth/einladungen.ts';
import type { Befehl } from './gateway/protocol.ts';
import type { Geraeteart, Terminal, TerminalProfil } from '../bedienung.ts';
import { MONTAGEN, montageVon, type Montage } from '../montage.ts';

export class BildschirmFehler extends Error {}

export interface BildschirmZeile {
  id: string;
  nummer: number;
  name: string;
  bereich_id: string;
  gruppe_id: string;
  gruppe: string | null;
  standort_id: string;
  standort: string;
  ausrichtung: 'quer' | 'hoch';
  drehung: number;
  aufloesung: string;
  /** Input of the display (0.110.0): null = learn at the next check, 'nicht' = do not correct. */
  display_eingang: string | null;
  geraeteart: Geraeteart;
  /** Only set for a terminal (check in the database). */
  terminal_profil: TerminalProfil | null;
  terminal_adresse: string | null;
  letzter_heartbeat: Date | null;
  messwerte: Record<string, unknown>;
  player_id: string | null;
  geraetekennung: string | null;
  zertifikat_gueltig_bis: Date | null;
  zertifikat_erneuert_am: Date | null;
  gekoppelt_am: Date | null;
  version: string | null;
  gesperrt: boolean;
}

/** Visible short code, e.g. S-03. */
export function kuerzel(nummer: number): string {
  return `S-${String(nummer).padStart(2, '0')}`;
}

const SELECT_BILDSCHIRM = `
  SELECT b.id, b.nummer, b.name, b.bereich_id, b.gruppe_id, g.name AS gruppe, b.standort_id,
         s.name AS standort, b.ausrichtung, b.drehung, b.aufloesung, b.display_eingang,
         b.geraeteart, b.terminal_profil, b.terminal_adresse, b.letzter_heartbeat, b.messwerte,
         p.id AS player_id, p.geraetekennung, p.zertifikat_gueltig_bis, p.zertifikat_erneuert_am,
         p.gekoppelt_am, p.version,
         (p.id IS NULL AND EXISTS (SELECT 1 FROM player x WHERE x.bildschirm_id = b.id AND x.gesperrt_am IS NOT NULL)) AS gesperrt
    FROM bildschirme b
    JOIN standorte s ON s.id = b.standort_id
    LEFT JOIN gruppen g ON g.id = b.gruppe_id
    LEFT JOIN player p ON p.bildschirm_id = b.id AND p.gesperrt_am IS NULL AND p.ersetzt_am IS NULL
   WHERE b.ausgemustert_am IS NULL`;

/** Screens visible in the context (RLS: area or location). */
export async function listBildschirme(
  c: PoolClient,
  gruppeId?: string | null,
): Promise<BildschirmZeile[]> {
  const { rows } = await c.query<BildschirmZeile>(
    `${SELECT_BILDSCHIRM} ${gruppeId ? 'AND b.gruppe_id = $1' : ''} ORDER BY b.nummer`,
    gruppeId ? [gruppeId] : [],
  );
  return rows;
}

export async function getBildschirm(c: PoolClient, id: string): Promise<BildschirmZeile | null> {
  const { rows } = await c.query<BildschirmZeile>(`${SELECT_BILDSCHIRM} AND b.id = $1`, [id]);
  return rows[0] ?? null;
}

export interface BefehlZeile {
  id: string;
  art: Befehl;
  status: 'offen' | 'gesendet' | 'ok' | 'fehler' | 'nicht_zugestellt';
  meldung: string | null;
  erstellt_am: Date;
  ergebnis_am: Date | null;
}

export async function listBefehle(
  c: PoolClient,
  bildschirmId: string,
  limit = 10,
): Promise<BefehlZeile[]> {
  const { rows } = await c.query<BefehlZeile>(
    `SELECT id, art, status, meldung, erstellt_am, ergebnis_am FROM befehle
      WHERE bildschirm_id = $1 ORDER BY erstellt_am DESC LIMIT $2`,
    [bildschirmId, limit],
  );
  return rows;
}

/** Creates a command; the gateway delivers it (NOTIFY) and records the result. */
export async function sendBefehl(
  c: PoolClient,
  b: { id: string; bereich_id: string; name: string },
  art: Befehl,
  von: Handelnd,
  ip: string | null,
): Promise<string> {
  const { rows } = await c.query<{ id: string }>(
    'INSERT INTO befehle (bildschirm_id, art, erstellt_von) VALUES ($1, $2, $3) RETURNING id',
    [b.id, art, von.id],
  );
  const id = rows[0]!.id;
  await writeAudit(c, {
    benutzer: von,
    bereichId: b.bereich_id,
    modul: 'bildschirme',
    aktion: 'befehl_gesendet',
    objekt: b.id,
    ergebnis: 'ok',
    details: { befehl: id, art, bildschirm: b.name },
    ip,
  });
  return id;
}

/** Locks the active player: certificate on the lock list, gateway disconnects (spec 6.1). */
export async function lockPlayer(
  c: PoolClient,
  b: { id: string; bereich_id: string; name: string },
  von: Handelnd,
  ip: string | null,
): Promise<void> {
  const { rows } = await c.query<{
    id: string;
    zertifikat_fingerabdruck: Buffer;
    zertifikat_seriennummer: string;
  }>(
    `UPDATE player SET gesperrt_am = now()
      WHERE bildschirm_id = $1 AND gesperrt_am IS NULL AND ersetzt_am IS NULL
      RETURNING id, zertifikat_fingerabdruck, zertifikat_seriennummer`,
    [b.id],
  );
  const p = rows[0];
  if (!p) throw new BildschirmFehler('Dieser Bildschirm hat kein aktives Gerät.');
  await c.query(
    `INSERT INTO zertifikat_sperren (fingerabdruck, seriennummer, player_id, grund)
     VALUES ($1, $2, $3, 'gesperrt') ON CONFLICT DO NOTHING`,
    [p.zertifikat_fingerabdruck, p.zertifikat_seriennummer, p.id],
  );
  await writeAudit(c, {
    benutzer: von,
    bereichId: b.bereich_id,
    modul: 'bildschirme',
    aktion: 'gesperrt',
    objekt: b.id,
    ergebnis: 'ok',
    details: { bildschirm: b.name, zertifikat_seriennummer: p.zertifikat_seriennummer },
    ip,
  });
}

/**
 * Moves a screen to another group (spec 6.1: set at pairing, changeable later by the IT).
 * The group decides the schedule; a group of another area moves the screen there too.
 */
export async function setGruppe(
  c: PoolClient,
  b: { id: string; bereich_id: string; gruppe_id: string; gruppe: string | null; name: string },
  gruppeId: string,
  von: Handelnd,
  ip: string | null,
): Promise<string> {
  const g = await c.query<{ name: string; bereich_id: string }>(
    'SELECT name, bereich_id FROM gruppen WHERE id = $1',
    [gruppeId],
  );
  const neu = g.rows[0];
  if (!neu) throw new BildschirmFehler('Diese Gruppe gibt es nicht.');
  if (gruppeId === b.gruppe_id) return neu.name;
  const r = await c.query(
    `UPDATE bildschirme SET gruppe_id = $2, bereich_id = $3
      WHERE id = $1 AND ausgemustert_am IS NULL`,
    [b.id, gruppeId, neu.bereich_id],
  );
  if (r.rowCount === 0) throw new BildschirmFehler('Diesen Bildschirm gibt es nicht mehr.');
  await writeAudit(c, {
    benutzer: von,
    bereichId: neu.bereich_id,
    modul: 'bildschirme',
    aktion: 'gruppe_geaendert',
    objekt: b.id,
    ergebnis: 'ok',
    details: {
      bildschirm: b.name,
      vorher: b.gruppe,
      nachher: neu.name,
      ...(neu.bereich_id !== b.bereich_id
        ? { bereich_vorher: b.bereich_id, bereich_nachher: neu.bereich_id }
        : {}),
    },
    ip,
  });
  return neu.name;
}

/**
 * Retires a screen (spec 6.2, decision 12/2026): its device is locked (certificate revoked),
 * the screen disappears from lists, groups and manifests. Nothing is deleted, so the audit
 * log and history keep their reference; a new device is paired as a new screen.
 */
export async function retireBildschirm(
  c: PoolClient,
  b: { id: string; bereich_id: string; name: string },
  von: Handelnd,
  ip: string | null,
): Promise<void> {
  const r = await c.query(
    'UPDATE bildschirme SET ausgemustert_am = now() WHERE id = $1 AND ausgemustert_am IS NULL',
    [b.id],
  );
  if (r.rowCount === 0) throw new BildschirmFehler('Diesen Bildschirm gibt es nicht mehr.');
  const { rows } = await c.query<{
    id: string;
    zertifikat_fingerabdruck: Buffer;
    zertifikat_seriennummer: string;
  }>(
    `UPDATE player SET gesperrt_am = now()
      WHERE bildschirm_id = $1 AND gesperrt_am IS NULL AND ersetzt_am IS NULL
      RETURNING id, zertifikat_fingerabdruck, zertifikat_seriennummer`,
    [b.id],
  );
  const p = rows[0];
  if (p) {
    await c.query(
      `INSERT INTO zertifikat_sperren (fingerabdruck, seriennummer, player_id, grund)
       VALUES ($1, $2, $3, 'ausgemustert') ON CONFLICT DO NOTHING`,
      [p.zertifikat_fingerabdruck, p.zertifikat_seriennummer, p.id],
    );
  }
  await writeAudit(c, {
    benutzer: von,
    bereichId: b.bereich_id,
    modul: 'bildschirme',
    aktion: 'ausgemustert',
    objekt: b.id,
    ergebnis: 'ok',
    details: { bildschirm: b.name, zertifikat_seriennummer: p?.zertifikat_seriennummer ?? null },
    ip,
  });
}

/** How the display is mounted: orientation of the contents and rotation of the picture. */
/** Longest name of a screen (as at pairing and in the manifest). */
export const BILDSCHIRM_NAME_MAX = 80;

/** Renames a screen (IT); the manifest follows, the short name `S-xx` stays. */
export async function umbenennen(
  c: PoolClient,
  b: { id: string; bereich_id: string; name: string },
  neu: string,
  von: Handelnd,
  ip: string | null,
): Promise<void> {
  const name = neu.trim();
  if (!name) throw new BildschirmFehler('Gib einen Namen ein.');
  if (name.length > BILDSCHIRM_NAME_MAX) throw new BildschirmFehler('Der Name ist zu lang.');
  if (name === b.name) return;
  const r = await c.query(
    'UPDATE bildschirme SET name = $2 WHERE id = $1 AND ausgemustert_am IS NULL',
    [b.id, name],
  );
  if (r.rowCount === 0) throw new BildschirmFehler('Diesen Bildschirm gibt es nicht mehr.');
  await writeAudit(c, {
    benutzer: von,
    bereichId: b.bereich_id,
    modul: 'bildschirme',
    aktion: 'umbenannt',
    objekt: b.id,
    ergebnis: 'ok',
    details: { vorher: b.name, nachher: name },
    ip,
  });
}

/** Inputs a Samsung display knows over MDC (names as the player reports them). */
export const DISPLAY_EINGAENGE = [
  'HDMI 1',
  'HDMI 2',
  'HDMI 3',
  'HDMI 4',
  'DisplayPort 1',
  'DisplayPort 2',
  'DisplayPort 3',
  'DVI',
  'PC',
  'MagicInfo',
] as const;

/**
 * Sets the input the player keeps the display on (0.110.0): a name, 'nicht' (do not
 * correct) or null (learn again at the next check over RS232). Logged; reaches the manifest.
 */
export async function setDisplayEingang(
  c: PoolClient,
  b: { id: string; bereich_id: string; name: string; display_eingang: string | null },
  eingang: string | null,
  von: Handelnd,
  ip: string | null,
): Promise<void> {
  if (eingang !== null && !/^[A-Za-z0-9 ]{1,20}$/.test(eingang)) {
    throw new BildschirmFehler('Wähle einen Eingang aus der Liste.');
  }
  const r = await c.query(
    'UPDATE bildschirme SET display_eingang = $2 WHERE id = $1 AND ausgemustert_am IS NULL',
    [b.id, eingang],
  );
  if (r.rowCount === 0) throw new BildschirmFehler('Diesen Bildschirm gibt es nicht mehr.');
  await writeAudit(c, {
    benutzer: von,
    bereichId: b.bereich_id,
    modul: 'bildschirme',
    aktion: 'display_eingang_gesetzt',
    objekt: b.id,
    ergebnis: 'ok',
    details: { bildschirm: b.name, vorher: b.display_eingang, nachher: eingang },
    ip,
  });
}

/** Profile and address of a stored terminal; null for an ordinary screen. */
export function terminalVon(
  b: Pick<BildschirmZeile, 'terminal_profil' | 'terminal_adresse'>,
): Terminal | null {
  return b.terminal_profil && b.terminal_adresse
    ? { profil: b.terminal_profil, adresse: b.terminal_adresse }
    : null;
}

/**
 * Makes a screen a terminal, changes its address or makes it an ordinary screen again (null).
 * The address must have passed terminalAdresse(). Logged; not in the manifest yet.
 */
export async function setBedienung(
  c: PoolClient,
  b: Pick<BildschirmZeile, 'id' | 'bereich_id' | 'name' | 'terminal_profil' | 'terminal_adresse'>,
  terminal: Terminal | null,
  von: Handelnd,
  ip: string | null,
): Promise<void> {
  const vorher = terminalVon(b);
  if (vorher?.profil === terminal?.profil && vorher?.adresse === terminal?.adresse) return;
  const r = await c.query(
    `UPDATE bildschirme SET geraeteart = $2, terminal_profil = $3, terminal_adresse = $4
      WHERE id = $1 AND ausgemustert_am IS NULL`,
    [
      b.id,
      terminal ? 'terminal' : 'bildschirm',
      terminal?.profil ?? null,
      terminal?.adresse ?? null,
    ],
  );
  if (r.rowCount === 0) throw new BildschirmFehler('Diesen Bildschirm gibt es nicht mehr.');
  await writeAudit(c, {
    benutzer: von,
    bereichId: b.bereich_id,
    modul: 'bildschirme',
    aktion: 'bedienung_geaendert',
    objekt: b.id,
    ergebnis: 'ok',
    details: { bildschirm: b.name, vorher, nachher: terminal },
    ip,
  });
}

export async function setMontage(
  c: PoolClient,
  b: {
    id: string;
    bereich_id: string;
    name: string;
    ausrichtung: 'quer' | 'hoch';
    drehung: number;
  },
  montage: Montage,
  von: Handelnd,
  ip: string | null,
): Promise<void> {
  const m = MONTAGEN[montage];
  const r = await c.query(
    'UPDATE bildschirme SET ausrichtung = $2, drehung = $3 WHERE id = $1 AND ausgemustert_am IS NULL',
    [b.id, m.ausrichtung, m.drehung],
  );
  if (r.rowCount === 0) throw new BildschirmFehler('Diesen Bildschirm gibt es nicht mehr.');
  await writeAudit(c, {
    benutzer: von,
    bereichId: b.bereich_id,
    modul: 'bildschirme',
    aktion: 'montage_geaendert',
    objekt: b.id,
    ergebnis: 'ok',
    details: {
      bildschirm: b.name,
      vorher: montageVon(b.ausrichtung, b.drehung),
      nachher: montage,
    },
    ip,
  });
}

export interface GruppeZeile {
  id: string;
  name: string;
  bereich_id: string;
  bildschirme: number;
  /** Short note for the group list and page. */
  beschreibung: string | null;
  /** Screens start at different slides (spec 9.1). */
  versetzt: boolean;
}

export async function listGruppenMitAnzahl(c: PoolClient): Promise<GruppeZeile[]> {
  const { rows } = await c.query<GruppeZeile>(
    `SELECT g.id, g.name, g.bereich_id, g.beschreibung, g.versetzt,
            (SELECT count(*)::int FROM bildschirme b WHERE b.gruppe_id = g.id AND b.ausgemustert_am IS NULL) AS bildschirme
       FROM gruppen g ORDER BY lower(g.name)`,
  );
  return rows;
}

export async function createGruppe(
  c: PoolClient,
  input: { name: string; bereichId: string },
  von: Handelnd,
  ip: string | null,
): Promise<string> {
  try {
    const { rows } = await c.query<{ id: string }>(
      'INSERT INTO gruppen (bereich_id, name) VALUES ($1, $2) RETURNING id',
      [input.bereichId, input.name],
    );
    await writeAudit(c, {
      benutzer: von,
      bereichId: input.bereichId,
      modul: 'bildschirme',
      aktion: 'gruppe_angelegt',
      objekt: rows[0]!.id,
      ergebnis: 'ok',
      details: { name: input.name },
      ip,
    });
    return rows[0]!.id;
  } catch (err) {
    if ((err as { code?: string }).code === '23505') {
      throw new BildschirmFehler('In diesem Bereich gibt es schon eine Gruppe mit diesem Namen.');
    }
    throw err;
  }
}

export const GRUPPE_NAME_MAX = 80;
export const GRUPPE_BESCHREIBUNG_MAX = 200;

/** Renames a group and sets its description (group page). */
export async function updateGruppe(
  c: PoolClient,
  id: string,
  input: { name: string; beschreibung: string | null },
  von: Handelnd,
  ip: string | null,
): Promise<void> {
  const vorher = await c.query<{ name: string; beschreibung: string | null; bereich_id: string }>(
    'SELECT name, beschreibung, bereich_id FROM gruppen WHERE id = $1',
    [id],
  );
  const alt = vorher.rows[0];
  if (!alt) throw new BildschirmFehler('Diese Gruppe gibt es nicht mehr.');
  if (alt.name === input.name && alt.beschreibung === input.beschreibung) return;
  try {
    await c.query('UPDATE gruppen SET name = $2, beschreibung = $3 WHERE id = $1', [
      id,
      input.name,
      input.beschreibung,
    ]);
  } catch (err) {
    if ((err as { code?: string }).code === '23505') {
      throw new BildschirmFehler('In diesem Bereich gibt es schon eine Gruppe mit diesem Namen.');
    }
    throw err;
  }
  await writeAudit(c, {
    benutzer: von,
    bereichId: alt.bereich_id,
    modul: 'bildschirme',
    aktion: 'gruppe_bearbeitet',
    objekt: id,
    ergebnis: 'ok',
    details: {
      vorher: { name: alt.name, beschreibung: alt.beschreibung },
      nachher: input,
    },
    ip,
  });
}

export async function deleteGruppe(c: PoolClient, id: string, von: Handelnd, ip: string | null) {
  const used = await c.query('SELECT 1 FROM bildschirme WHERE gruppe_id = $1 LIMIT 1', [id]);
  if (used.rowCount) throw new BildschirmFehler('Die Gruppe enthält noch Bildschirme.');
  const { rows } = await c.query<{ name: string; bereich_id: string }>(
    'DELETE FROM gruppen WHERE id = $1 RETURNING name, bereich_id',
    [id],
  );
  if (!rows[0]) throw new BildschirmFehler('Diese Gruppe gibt es nicht mehr.');
  await writeAudit(c, {
    benutzer: von,
    bereichId: rows[0].bereich_id,
    modul: 'bildschirme',
    aktion: 'gruppe_geloescht',
    objekt: id,
    ergebnis: 'ok',
    details: { name: rows[0].name },
    ip,
  });
}

export interface StandortZeile {
  id: string;
  kuerzel: string;
  name: string;
  bildschirme: number;
}

export async function listStandorteMitAnzahl(c: PoolClient): Promise<StandortZeile[]> {
  const { rows } = await c.query<StandortZeile>(
    `SELECT s.id, s.kuerzel, s.name,
            (SELECT count(*)::int FROM bildschirme b WHERE b.standort_id = s.id AND b.ausgemustert_am IS NULL) AS bildschirme
       FROM standorte s ORDER BY lower(s.name)`,
  );
  return rows;
}

export async function createStandort(
  c: PoolClient,
  input: { kuerzel: string; name: string },
  von: Handelnd,
  ip: string | null,
): Promise<void> {
  try {
    const { rows } = await c.query<{ id: string }>(
      'INSERT INTO standorte (kuerzel, name) VALUES ($1, $2) RETURNING id',
      [input.kuerzel, input.name],
    );
    await writeAudit(c, {
      benutzer: von,
      modul: 'verwaltung',
      aktion: 'standort_angelegt',
      objekt: rows[0]!.id,
      ergebnis: 'ok',
      details: { kuerzel: input.kuerzel, name: input.name },
      ip,
    });
  } catch (err) {
    if ((err as { code?: string }).code === '23505')
      throw new BildschirmFehler('Dieses Kürzel ist schon vergeben.');
    throw err;
  }
}

export async function deleteStandort(c: PoolClient, id: string, von: Handelnd, ip: string | null) {
  const used = await c.query(
    `SELECT 1 FROM bildschirme WHERE standort_id = $1
     UNION ALL SELECT 1 FROM rollen_zuweisungen WHERE standort_id = $1
     UNION ALL SELECT 1 FROM sso_gruppen WHERE standort_id = $1 LIMIT 1`,
    [id],
  );
  if (used.rowCount)
    throw new BildschirmFehler('Der Standort wird noch verwendet (Bildschirme oder Rollen).');
  const { rows } = await c.query<{ name: string }>(
    'DELETE FROM standorte WHERE id = $1 RETURNING name',
    [id],
  );
  if (!rows[0]) throw new BildschirmFehler('Diesen Standort gibt es nicht mehr.');
  await writeAudit(c, {
    benutzer: von,
    modul: 'verwaltung',
    aktion: 'standort_geloescht',
    objekt: id,
    ergebnis: 'ok',
    details: { name: rows[0].name },
    ip,
  });
}
