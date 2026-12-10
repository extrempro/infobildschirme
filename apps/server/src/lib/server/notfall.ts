// Notfall (spec 10): full-screen message on all screens of a target until someone ends it.
// The worker puts the active emergency into the manifests (trigger on notfaelle); players
// from 0.20.0 show it above everything.
import type { PoolClient } from 'pg';
import { writeAudit } from './audit.ts';
import type { Handelnd } from './auth/einladungen.ts';
import { bildschirmStatus } from './bildschirm-status.ts';
import { AB_VERSION, faehigkeiten } from './manifest/bauen.ts';

export class NotfallFehler extends Error {}

export const MAX_TEXT = 300;

export type ZielArt = 'bereich' | 'standort' | 'gruppe';

export interface Ziel {
  bereichId: string;
  art: ZielArt;
  /** Location or group; null for the whole area. */
  id: string | null;
}

export interface NotfallText {
  id: string;
  titel: string;
  text: string;
}

export async function listTexte(c: PoolClient): Promise<NotfallText[]> {
  const { rows } = await c.query<NotfallText>(
    'SELECT id, titel, text FROM notfall_texte ORDER BY reihenfolge, titel',
  );
  return rows;
}

/** Cleans a message: trimmed, line breaks kept (at most two in a row), length checked. */
export function textPruefen(roh: string): string {
  const t = roh
    .replace(/\r\n?/g, '\n')
    // eslint-disable-next-line no-control-regex -- removing exactly these characters
    .replace(/[\u0000-\u0009\u000B-\u001F\u007F]/g, '')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
  if (!t) throw new NotfallFehler('Gib einen Text ein oder wähle eine Vorlage.');
  if (t.length > MAX_TEXT) {
    throw new NotfallFehler(`Der Text ist zu lang (höchstens ${MAX_TEXT} Zeichen).`);
  }
  return t;
}

export async function textAnlegen(
  c: PoolClient,
  titel: string,
  text: string,
  von: Handelnd,
  ip: string | null,
): Promise<void> {
  const t = textPruefen(text);
  const name = titel.trim();
  if (!name || name.length > 80)
    throw new NotfallFehler('Gib einen Titel mit höchstens 80 Zeichen ein.');
  await c.query(
    `INSERT INTO notfall_texte (titel, text, reihenfolge)
     VALUES ($1, $2, (SELECT coalesce(max(reihenfolge), 0) + 1 FROM notfall_texte))`,
    [name, t],
  );
  await writeAudit(c, {
    benutzer: von,
    modul: 'notfall',
    aktion: 'text_angelegt',
    ergebnis: 'ok',
    details: { titel: name, text: t },
    ip,
  });
}

export async function textLoeschen(
  c: PoolClient,
  id: string,
  von: Handelnd,
  ip: string | null,
): Promise<void> {
  const { rows } = await c.query<{ titel: string }>(
    'DELETE FROM notfall_texte WHERE id = $1 RETURNING titel',
    [id],
  );
  if (!rows[0]) throw new NotfallFehler('Diesen Text gibt es nicht mehr.');
  await writeAudit(c, {
    benutzer: von,
    modul: 'notfall',
    aktion: 'text_geloescht',
    objekt: id,
    ergebnis: 'ok',
    details: { titel: rows[0].titel },
    ip,
  });
}

export interface ZielAuswahl {
  bereiche: { id: string; name: string }[];
  standorte: { id: string; name: string }[];
  gruppen: { id: string; name: string; bereichId: string }[];
}

/** Areas, locations (with screens of the area) and groups to choose from. */
export async function zielAuswahl(
  c: PoolClient,
  bereiche: readonly string[],
): Promise<ZielAuswahl> {
  const b = await c.query<{ id: string; name: string }>(
    'SELECT id, name FROM bereiche WHERE id = ANY ($1::uuid[]) ORDER BY name',
    [bereiche],
  );
  const s = await c.query<{ id: string; name: string }>(
    `SELECT DISTINCT s.id, s.name FROM standorte s JOIN bildschirme x ON x.standort_id = s.id
      WHERE x.bereich_id = ANY ($1::uuid[]) AND x.ausgemustert_am IS NULL ORDER BY s.name`,
    [bereiche],
  );
  const g = await c.query<{ id: string; name: string; bereichId: string }>(
    `SELECT id, name, bereich_id AS "bereichId" FROM gruppen
      WHERE bereich_id = ANY ($1::uuid[]) ORDER BY name`,
    [bereiche],
  );
  return { bereiche: b.rows, standorte: s.rows, gruppen: g.rows };
}

export interface Betroffen {
  anzahl: number;
  /** Not connected now: they show the emergency only when they connect again. */
  offline: number;
  /** Players before 0.20.0 do not know the emergency display. */
  zuAlt: number;
  namen: string[];
}

/** Screens of a target with how many can show the emergency now. */
export async function betroffen(c: PoolClient, ziel: Ziel, now = Date.now()): Promise<Betroffen> {
  const { rows } = await c.query<{
    name: string;
    letzter_heartbeat: Date | null;
    version: string | null;
  }>(
    `SELECT b.name, b.letzter_heartbeat, p.version
       FROM bildschirme b
       LEFT JOIN player p ON p.bildschirm_id = b.id AND p.gesperrt_am IS NULL AND p.ersetzt_am IS NULL
      WHERE b.ausgemustert_am IS NULL AND b.bereich_id = $1
        AND ($2 <> 'standort' OR b.standort_id = $3::uuid)
        AND ($2 <> 'gruppe' OR b.gruppe_id = $3::uuid)
      ORDER BY b.nummer`,
    [ziel.bereichId, ziel.art, ziel.id],
  );
  let offline = 0;
  let zuAlt = 0;
  for (const r of rows) {
    const s = bildschirmStatus({ letzterHeartbeat: r.letzter_heartbeat, messwerte: {} }, now);
    if (s.status !== 'online' && s.status !== 'warnung') offline += 1;
    else if (!faehigkeiten(r.version).notfall) zuAlt += 1;
  }
  return { anzahl: rows.length, offline, zuAlt, namen: rows.map((r) => r.name) };
}

/** Minimum player version for the emergency display, for messages. */
export const NOTFALL_AB = AB_VERSION.notfall.join('.');

async function zielName(c: PoolClient, ziel: Ziel): Promise<string> {
  const b = await c.query<{ name: string }>('SELECT name FROM bereiche WHERE id = $1', [
    ziel.bereichId,
  ]);
  const bereich = b.rows[0]?.name ?? 'Bereich';
  if (ziel.art === 'bereich') return `alle Bildschirme in ${bereich}`;
  const r = await c.query<{ name: string }>(
    ziel.art === 'standort'
      ? 'SELECT name FROM standorte WHERE id = $1'
      : 'SELECT name FROM gruppen WHERE id = $1 AND bereich_id = $2',
    ziel.art === 'standort' ? [ziel.id] : [ziel.id, ziel.bereichId],
  );
  const name = r.rows[0]?.name;
  if (!name) throw new NotfallFehler('Dieses Ziel gibt es nicht.');
  return `${ziel.art === 'standort' ? 'Standort' : 'Gruppe'} „${name}“ (${bereich})`;
}

export async function ausloesen(
  c: PoolClient,
  ziel: Ziel,
  rohText: string,
  von: Handelnd,
  ip: string | null,
): Promise<{ id: string; anzahl: number }> {
  const text = textPruefen(rohText);
  if (ziel.art !== 'bereich' && !ziel.id) throw new NotfallFehler('Wähle Standort oder Gruppe.');
  const name = await zielName(c, ziel);
  const b = await betroffen(c, ziel);
  if (b.anzahl === 0) throw new NotfallFehler('Für dieses Ziel gibt es keine Bildschirme.');
  const { rows } = await c.query<{ id: string }>(
    `INSERT INTO notfaelle (bereich_id, ziel_art, standort_id, gruppe_id, text, ausgeloest_von, ausgeloest_name)
     VALUES ($1, $2, $3, $4, $5, $6, $7) RETURNING id`,
    [
      ziel.bereichId,
      ziel.art,
      ziel.art === 'standort' ? ziel.id : null,
      ziel.art === 'gruppe' ? ziel.id : null,
      text,
      von.id,
      von.anzeigename,
    ],
  );
  const id = rows[0]!.id;
  await writeAudit(c, {
    benutzer: von,
    bereichId: ziel.bereichId,
    modul: 'notfall',
    aktion: 'notfall_ausgeloest',
    objekt: id,
    ergebnis: 'ok',
    details: { text, ziel: name, bildschirme: b.anzahl, offline: b.offline, zu_alt: b.zuAlt },
    ip,
  });
  return { id, anzahl: b.anzahl };
}

export interface AktiverNotfall {
  id: string;
  bereichId: string;
  ziel: string;
  text: string;
  ausgeloestAm: Date;
  ausgeloestVon: string | null;
  anzahl: number;
}

export async function listAktive(c: PoolClient): Promise<AktiverNotfall[]> {
  const { rows } = await c.query<{
    id: string;
    bereich_id: string;
    ziel_art: ZielArt;
    standort_id: string | null;
    gruppe_id: string | null;
    text: string;
    ausgeloest_am: Date;
    ausgeloest_name: string | null;
  }>(
    `SELECT id, bereich_id, ziel_art, standort_id, gruppe_id, text, ausgeloest_am, ausgeloest_name
       FROM notfaelle WHERE beendet_am IS NULL ORDER BY ausgeloest_am DESC`,
  );
  const out: AktiverNotfall[] = [];
  for (const r of rows) {
    const ziel: Ziel = {
      bereichId: r.bereich_id,
      art: r.ziel_art,
      id: r.standort_id ?? r.gruppe_id,
    };
    out.push({
      id: r.id,
      bereichId: r.bereich_id,
      ziel: await zielName(c, ziel).catch(() => 'Ziel nicht mehr vorhanden'),
      text: r.text,
      ausgeloestAm: r.ausgeloest_am,
      ausgeloestVon: r.ausgeloest_name,
      anzahl: (await betroffen(c, ziel)).anzahl,
    });
  }
  return out;
}

/** Ends an emergency; the duration goes to the log (spec 10). */
export async function beenden(
  c: PoolClient,
  id: string,
  erlaubteBereiche: readonly string[],
  von: Handelnd,
  ip: string | null,
): Promise<void> {
  const { rows } = await c.query<{ bereich_id: string; text: string; ausgeloest_am: Date }>(
    `UPDATE notfaelle SET beendet_am = now(), beendet_von = $2, beendet_name = $3
      WHERE id = $1 AND beendet_am IS NULL AND bereich_id = ANY ($4::uuid[])
      RETURNING bereich_id, text, ausgeloest_am`,
    [id, von.id, von.anzeigename, erlaubteBereiche],
  );
  const n = rows[0];
  if (!n) throw new NotfallFehler('Dieser Notfall ist schon beendet oder nicht in deinem Bereich.');
  await writeAudit(c, {
    benutzer: von,
    bereichId: n.bereich_id,
    modul: 'notfall',
    aktion: 'notfall_beendet',
    objekt: id,
    ergebnis: 'ok',
    details: {
      text: n.text,
      dauer_minuten: Math.max(0, Math.round((Date.now() - n.ausgeloest_am.getTime()) / 60_000)),
    },
    ip,
  });
}

/** Active emergencies visible in the context, newest first (banner in the header). */
export async function aktiveKurz(c: PoolClient): Promise<{ id: string; text: string }[]> {
  const { rows } = await c.query<{ id: string; text: string }>(
    'SELECT id, text FROM notfaelle WHERE beendet_am IS NULL ORDER BY ausgeloest_am DESC LIMIT 3',
  );
  return rows;
}
