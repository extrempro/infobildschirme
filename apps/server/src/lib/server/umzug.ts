// Moving and copying contents to another area (from 0.75.0, IT only): media, pages, playlists
// and wayfinding views. A copy takes along what the object needs (a playlist its slides, media
// and pages, a page its media) and is independent afterwards; files are stored by content, so
// a copy costs no storage. Moving is copying plus removing the original – allowed only when
// nothing in the old area still uses it (schedules, sharing, screens, other playlists …).
import type { PoolClient } from 'pg';
import { writeAudit } from './audit.ts';
import type { Handelnd } from './auth/einladungen.ts';
import { funktionPruefen, InhaltFehler, medienKuerzel, playlistKuerzel } from './inhalte.ts';
import { seitenKuerzel } from './seiten.ts';
import { wegweiserKuerzel } from './wegweiser.ts';

export const UMZUG_ARTEN = ['medium', 'seite', 'playlist', 'wegweiser'] as const;
export type UmzugArt = (typeof UMZUG_ARTEN)[number];

export const UMZUG_NAME: Record<UmzugArt, string> = {
  medium: 'Medium',
  seite: 'Seite',
  playlist: 'Playlist',
  wegweiser: 'Wegweiser',
};

/** Tables a copy may write (names are never taken from input). */
const TABELLEN = [
  'medien',
  'medien_varianten',
  'seiten',
  'folien',
  'playlists',
  'playlist_folien',
  'wegweiser',
  'wegweiser_ebenen',
  'wegweiser_symbole',
  'wegweiser_regeln',
] as const;
type Tabelle = (typeof TABELLEN)[number];

const TABELLE: Record<UmzugArt, Tabelle> = {
  medium: 'medien',
  seite: 'seiten',
  playlist: 'playlists',
  wegweiser: 'wegweiser',
};

type Spalte = { name: string; typ: string };

/** Insertable columns of a table (no identity or generated columns) with their types. */
async function spalten(c: PoolClient, t: Tabelle): Promise<Spalte[]> {
  const r = await c.query<Spalte>(
    `SELECT attname AS name, format_type(atttypid, atttypmod) AS typ
       FROM pg_attribute
      WHERE attrelid = $1::regclass AND attnum > 0 AND NOT attisdropped
        AND attidentity = '' AND attgenerated = ''
      ORDER BY attnum`,
    [t],
  );
  return r.rows;
}

const ident = (s: string) => `"${s.replace(/"/g, '""')}"`;

/**
 * Copies the rows of `t` where `wo` equals `wert`, with `setze` replacing columns. Rows with an
 * `id` are copied one by one and get a new id (column default); returns new ids by old ones.
 */
export async function zeilenKopieren(
  c: PoolClient,
  t: Tabelle,
  wo: string,
  wert: string,
  setze: Record<string, unknown>,
): Promise<Map<string, string>> {
  if (!(TABELLEN as readonly string[]).includes(t)) throw new Error('Tabelle nicht erlaubt');
  const sp = await spalten(c, t);
  if (!sp.some((s) => s.name === wo)) throw new Error('Spalte nicht erlaubt');
  const mitId = sp.some((s) => s.name === 'id');
  const werte: unknown[] = [];
  const ziel: string[] = [];
  const quelle: string[] = [];
  for (const s of sp) {
    if (s.name === 'id') continue;
    ziel.push(ident(s.name));
    if (s.name in setze) {
      werte.push(setze[s.name]);
      quelle.push(`$${werte.length + 1}::${s.typ}`);
    } else {
      quelle.push(ident(s.name));
    }
  }
  const einfuegen = (wo2: string) =>
    `INSERT INTO ${ident(t)} (${ziel.join(', ')}) SELECT ${quelle.join(', ')} FROM ${ident(t)}
      WHERE ${ident(wo2)} = $1${mitId ? ' RETURNING id' : ''}`;
  const neu = new Map<string, string>();
  if (!mitId) {
    await c.query(einfuegen(wo), [wert, ...werte]);
    return neu;
  }
  const alte = await c.query<{ id: string }>(
    `SELECT id FROM ${ident(t)} WHERE ${ident(wo)} = $1 ORDER BY id`,
    [wert],
  );
  for (const a of alte.rows) {
    const r = await c.query<{ id: string }>(einfuegen('id'), [a.id, ...werte]);
    neu.set(a.id, r.rows[0]!.id);
  }
  return neu;
}

/** One copy run: the same medium or page is copied only once. */
interface Lauf {
  ziel: string;
  von: Handelnd;
  medien: Map<string, string>;
  seiten: Map<string, string>;
}

const neuAngelegt = (l: Lauf) => ({
  bereich_id: l.ziel,
  erstellt_von: l.von.id,
  erstellt_am: new Date(),
  geaendert_am: new Date(),
});

async function mediumKopieren(c: PoolClient, l: Lauf, id: string): Promise<string> {
  const schon = l.medien.get(id);
  if (schon) return schon;
  const m = await c.query<{ status: string; name: string }>(
    'SELECT status, name FROM medien WHERE id = $1',
    [id],
  );
  if (!m.rows[0]) throw new InhaltFehler('Ein Medium gibt es nicht mehr. Lade die Seite neu.');
  if (m.rows[0].status !== 'fertig') {
    throw new InhaltFehler(
      `Das Medium „${m.rows[0].name}“ wird noch verarbeitet oder hat einen Fehler. Versuche es später.`,
    );
  }
  const neu = (await zeilenKopieren(c, 'medien', 'id', id, neuAngelegt(l))).get(id)!;
  await zeilenKopieren(c, 'medien_varianten', 'medium_id', id, { medium_id: neu });
  l.medien.set(id, neu);
  return neu;
}

type Zone = { art: string; medium?: string };

async function seiteKopieren(c: PoolClient, l: Lauf, id: string): Promise<string> {
  const schon = l.seiten.get(id);
  if (schon) return schon;
  await funktionPruefen(c, l.ziel, 'seiten');
  const s = await c.query<{ zonen: Zone[] }>('SELECT zonen FROM seiten WHERE id = $1', [id]);
  if (!s.rows[0]) throw new InhaltFehler('Eine Seite gibt es nicht mehr. Lade die Seite neu.');
  const zonen: Zone[] = [];
  for (const z of s.rows[0].zonen) {
    zonen.push(
      z.art === 'medium' && z.medium ? { ...z, medium: await mediumKopieren(c, l, z.medium) } : z,
    );
  }
  const neu = (
    await zeilenKopieren(c, 'seiten', 'id', id, { ...neuAngelegt(l), zonen: JSON.stringify(zonen) })
  ).get(id)!;
  l.seiten.set(id, neu);
  return neu;
}

async function folieKopieren(c: PoolClient, l: Lauf, id: string): Promise<string> {
  const f = await c.query<{
    art: string;
    vorlage: string | null;
    medium_id: string | null;
    seite_id: string | null;
  }>('SELECT art, vorlage, medium_id, seite_id FROM folien WHERE id = $1', [id]);
  const x = f.rows[0];
  if (!x) throw new InhaltFehler('Eine Folie gibt es nicht mehr. Lade die Seite neu.');
  if (x.vorlage) await funktionPruefen(c, l.ziel, x.vorlage);
  const setze: Record<string, unknown> = { bereich_id: l.ziel, erstellt_am: new Date() };
  if (x.medium_id) setze.medium_id = await mediumKopieren(c, l, x.medium_id);
  if (x.seite_id) setze.seite_id = await seiteKopieren(c, l, x.seite_id);
  return (await zeilenKopieren(c, 'folien', 'id', id, setze)).get(id)!;
}

/** A name free in the target area: „Name“, else „Name (Kopie)“, „Name (Kopie 2)“ … */
async function freierName(c: PoolClient, ziel: string, name: string, max: number) {
  for (let i = 1; i < 100; i++) {
    const zusatz = i === 1 ? '' : i === 2 ? ' (Kopie)' : ` (Kopie ${i - 1})`;
    const kandidat = `${name.slice(0, max - zusatz.length)}${zusatz}`;
    const r = await c.query('SELECT 1 FROM playlists WHERE bereich_id = $1 AND name = $2', [
      ziel,
      kandidat,
    ]);
    if (r.rowCount === 0) return kandidat;
  }
  throw new InhaltFehler('Im Zielbereich gibt es schon zu viele Playlists mit diesem Namen.');
}

async function playlistKopieren(c: PoolClient, l: Lauf, id: string): Promise<string> {
  const p = await c.query<{ name: string }>('SELECT name FROM playlists WHERE id = $1', [id]);
  const name = await freierName(c, l.ziel, p.rows[0]!.name, 80);
  // the foot strip belongs to the old area (from 0.88.0): the copy starts without one
  const neu = (
    await zeilenKopieren(c, 'playlists', 'id', id, {
      ...neuAngelegt(l),
      name,
      fussleiste_id: null,
      fussleiste_pruefen: false,
    })
  ).get(id)!;
  const pf = await c.query<{ folie_id: string; position: number }>(
    'SELECT folie_id, position FROM playlist_folien WHERE playlist_id = $1 ORDER BY position',
    [id],
  );
  for (const x of pf.rows) {
    const folie = await folieKopieren(c, l, x.folie_id);
    await c.query(
      'INSERT INTO playlist_folien (playlist_id, folie_id, bereich_id, position) VALUES ($1, $2, $3, $4)',
      [neu, folie, l.ziel, x.position],
    );
  }
  return neu;
}

async function wegweiserKopieren(c: PoolClient, l: Lauf, id: string): Promise<string> {
  await funktionPruefen(c, l.ziel, 'wegweiser');
  const neu = (await zeilenKopieren(c, 'wegweiser', 'id', id, neuAngelegt(l))).get(id)!;
  const ebenen = await zeilenKopieren(c, 'wegweiser_ebenen', 'wegweiser_id', id, {
    wegweiser_id: neu,
    bereich_id: l.ziel,
  });
  for (const [alt, ebene] of ebenen) {
    const symbole = await zeilenKopieren(c, 'wegweiser_symbole', 'ebene_id', alt, {
      ebene_id: ebene,
      bereich_id: l.ziel,
    });
    for (const [altS, symbol] of symbole) {
      await zeilenKopieren(c, 'wegweiser_regeln', 'symbol_id', altS, {
        symbol_id: symbol,
        bereich_id: l.ziel,
      });
    }
  }
  return neu;
}

interface Objekt {
  bereich_id: string;
  bereich: string;
  name: string;
  nummer: number;
}

async function objekt(c: PoolClient, art: UmzugArt, id: string): Promise<Objekt> {
  const r = await c.query<Objekt>(
    `SELECT o.bereich_id, b.name AS bereich, o.name, o.nummer
       FROM ${ident(TABELLE[art])} o JOIN bereiche b ON b.id = o.bereich_id WHERE o.id = $1`,
    [id],
  );
  if (!r.rows[0]) throw new InhaltFehler(`Diese ${UMZUG_NAME[art]} gibt es nicht mehr.`);
  return r.rows[0];
}

export function umzugKuerzel(art: UmzugArt, nummer: number): string {
  if (art === 'medium') return medienKuerzel(nummer);
  if (art === 'seite') return seitenKuerzel(nummer);
  if (art === 'playlist') return playlistKuerzel(nummer);
  return wegweiserKuerzel(nummer);
}

const liste = (namen: string[]) => namen.map((n) => `„${n}“`).join(', ');

/**
 * What in the old area still uses the object – moving is refused while there is any (copying
 * is always possible). Each entry says what to do.
 */
export async function umzugHindernisse(
  c: PoolClient,
  art: UmzugArt,
  id: string,
): Promise<string[]> {
  const h: string[] = [];
  const namen = async (sql: string) =>
    (await c.query<{ name: string }>(sql, [id])).rows.map((r) => r.name);
  if (art === 'medium') {
    const p = await namen(
      `SELECT DISTINCT p.name FROM folien f JOIN playlist_folien pf ON pf.folie_id = f.id
         JOIN playlists p ON p.id = pf.playlist_id WHERE f.medium_id = $1 ORDER BY 1`,
    );
    if (p.length) h.push(`Steht in den Playlists ${liste(p)}.`);
    const s = await namen(
      `SELECT name FROM seiten s WHERE EXISTS (SELECT 1 FROM jsonb_array_elements(s.zonen) z
         WHERE z ->> 'art' = 'medium' AND z ->> 'medium' = $1::text) ORDER BY 1`,
    );
    if (s.length) h.push(`Steht auf den Seiten ${liste(s)}.`);
    const k = await namen(
      `SELECT p.titel AS name FROM kampagnen k JOIN spielplan_produktionen p ON p.id = k.produktion_id
        WHERE $1 IN (k.quer_medium_id, k.hoch_medium_id) ORDER BY 1`,
    );
    if (k.length) h.push(`Gehört zu den Kampagnen ${liste(k)}.`);
  }
  if (art === 'seite') {
    const p = await namen(
      `SELECT DISTINCT p.name FROM folien f JOIN playlist_folien pf ON pf.folie_id = f.id
         JOIN playlists p ON p.id = pf.playlist_id WHERE f.seite_id = $1 ORDER BY 1`,
    );
    if (p.length) h.push(`Steht in den Playlists ${liste(p)}.`);
  }
  if (art === 'playlist') {
    const g = await namen(
      `SELECT DISTINCT g.name FROM zeitplan_eintraege z JOIN gruppen g ON g.id = z.gruppe_id
        WHERE z.playlist_id = $1 ORDER BY 1`,
    );
    if (g.length) h.push(`Ist im Zeitplan der Gruppen ${liste(g)} eingeplant.`);
    const m = await namen(
      `SELECT DISTINCT b.name FROM bildschirm_mitnutzung m JOIN bildschirme b ON b.id = m.bildschirm_id
        WHERE m.playlist_id = $1 ORDER BY 1`,
    );
    if (m.length) h.push(`Läuft als Mitnutzung auf ${liste(m)}.`);
  }
  if (art === 'wegweiser') {
    const b = await namen(
      `SELECT name FROM bildschirme WHERE wegweiser_id = $1 AND ausgemustert_am IS NULL ORDER BY nummer`,
    );
    if (b.length) h.push(`Läuft auf den Bildschirmen ${liste(b)}.`);
  }
  return h;
}

async function zielPruefen(c: PoolClient, quelle: Objekt, ziel: string) {
  if (ziel === quelle.bereich_id) {
    throw new InhaltFehler('Wähle einen anderen Bereich als den, in dem es schon liegt.');
  }
  const r = await c.query<{ name: string }>('SELECT name FROM bereiche WHERE id = $1', [ziel]);
  if (!r.rows[0]) throw new InhaltFehler('Diesen Bereich gibt es nicht.');
  return r.rows[0].name;
}

async function kopie(c: PoolClient, art: UmzugArt, id: string, l: Lauf): Promise<string> {
  if (art === 'medium') return mediumKopieren(c, l, id);
  if (art === 'seite') return seiteKopieren(c, l, id);
  if (art === 'playlist') return playlistKopieren(c, l, id);
  return wegweiserKopieren(c, l, id);
}

export interface UmzugErgebnis {
  id: string;
  kuerzel: string;
  /** Media and pages copied along (not counting the object). */
  mitgenommen: number;
}

/** Copies the object with what it needs into another area. */
export async function inBereichKopieren(
  c: PoolClient,
  art: UmzugArt,
  id: string,
  ziel: string,
  von: Handelnd,
  ip: string | null,
): Promise<UmzugErgebnis> {
  const o = await objekt(c, art, id);
  const zielName = await zielPruefen(c, o, ziel);
  const l: Lauf = { ziel, von, medien: new Map(), seiten: new Map() };
  const neu = await kopie(c, art, id, l);
  const n = await objekt(c, art, neu);
  const mitgenommen = l.medien.size + l.seiten.size - (art === 'medium' || art === 'seite' ? 1 : 0);
  const details = {
    art,
    name: o.name,
    von: o.bereich,
    nach: zielName,
    kopie: umzugKuerzel(art, n.nummer),
    mitgenommen,
  };
  await writeAudit(c, {
    benutzer: von,
    bereichId: ziel,
    modul: 'inhalte',
    aktion: 'in_bereich_kopiert',
    objekt: umzugKuerzel(art, n.nummer),
    ergebnis: 'ok',
    details: { ...details, quelle: umzugKuerzel(art, o.nummer) },
    ip,
  });
  return { id: neu, kuerzel: umzugKuerzel(art, n.nummer), mitgenommen };
}

/**
 * Moves the object: a copy in the target area, the original removed. Refused while something
 * in the old area still uses it (see umzugHindernisse). What the object used (media, pages)
 * stays in the old area as well; the moved object uses its own copies.
 */
export async function inBereichVerschieben(
  c: PoolClient,
  art: UmzugArt,
  id: string,
  ziel: string,
  von: Handelnd,
  ip: string | null,
): Promise<UmzugErgebnis> {
  const o = await objekt(c, art, id);
  const zielName = await zielPruefen(c, o, ziel);
  const h = await umzugHindernisse(c, art, id);
  if (h.length) {
    throw new InhaltFehler(
      `${UMZUG_NAME[art]} „${o.name}“ wird im Bereich „${o.bereich}“ noch verwendet: ${h.join(' ')} Ändere das zuerst oder kopiere stattdessen.`,
    );
  }
  const l: Lauf = { ziel, von, medien: new Map(), seiten: new Map() };
  const neu = await kopie(c, art, id, l);
  if (art === 'playlist') {
    await c.query(
      'DELETE FROM folien WHERE id IN (SELECT folie_id FROM playlist_folien WHERE playlist_id = $1)',
      [id],
    );
  }
  if (art === 'medium') await c.query('DELETE FROM folien WHERE medium_id = $1', [id]);
  if (art === 'wegweiser') {
    await c.query('UPDATE bildschirme SET wegweiser_id = NULL WHERE wegweiser_id = $1', [id]);
  }
  await c.query(`DELETE FROM ${ident(TABELLE[art])} WHERE id = $1`, [id]);
  const n = await objekt(c, art, neu);
  const details = {
    art,
    name: o.name,
    von: o.bereich,
    nach: zielName,
    vorher: umzugKuerzel(art, o.nummer),
    nachher: umzugKuerzel(art, n.nummer),
  };
  for (const bereichId of [o.bereich_id, ziel]) {
    await writeAudit(c, {
      benutzer: von,
      bereichId,
      modul: 'inhalte',
      aktion: 'in_bereich_verschoben',
      objekt: umzugKuerzel(art, n.nummer),
      ergebnis: 'ok',
      details,
      ip,
    });
  }
  const mitgenommen = l.medien.size + l.seiten.size - (art === 'medium' || art === 'seite' ? 1 : 0);
  return { id: neu, kuerzel: umzugKuerzel(art, n.nummer), mitgenommen };
}
