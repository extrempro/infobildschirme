// Foot strips („Fußleisten“, from 0.88.0, decision 12/2026, variant B): a collection per area;
// a playlist picks one, which stands under all its slides. Three places left to right, each
// with one content. Runs inside the content context (RLS per area).
import { FUSS_INHALTE, type FussInhalt } from '@infobildschirme/manifest';
import type { PoolClient } from 'pg';
import { writeAudit } from './audit.ts';
import type { Handelnd } from './auth/einladungen.ts';
import { InhaltFehler, namePruefen, playlistKuerzel } from './inhalte.ts';

export { FUSS_INHALTE, type FussInhalt };
export type Plaetze = [FussInhalt, FussInhalt, FussInhalt];

export const FUSS_INHALT_TEXT: Record<FussInhalt, string> = {
  logo: 'Logo',
  uhr: 'Uhr und Datum',
  vorstellung: 'Nächste Vorstellung',
  adresse: 'Web-Adresse mit QR-Code',
  leer: 'Leer',
};
export const PLATZ_TEXT = ['Links', 'Mitte', 'Rechts'] as const;
/** Default of a new foot strip. */
export const PLAETZE_VORGABE: Plaetze = ['logo', 'vorstellung', 'uhr'];

export function fussleistenKuerzel(nummer: number): string {
  return `F-${String(nummer).padStart(2, '0')}`;
}

/** „Logo · Nächste Vorstellung · Uhr und Datum“ (empty places left out). */
export function plaetzeText(p: readonly FussInhalt[]): string {
  const teile = p.filter((x) => x !== 'leer').map((x) => FUSS_INHALT_TEXT[x]);
  return teile.length ? teile.join(' · ') : 'Leer';
}

/** Places from stored JSON; anything broken reads as the default. */
export function plaetzeLesen(roh: unknown): Plaetze {
  if (
    Array.isArray(roh) &&
    roh.length === 3 &&
    roh.every((x) => (FUSS_INHALTE as readonly unknown[]).includes(x))
  ) {
    return roh as Plaetze;
  }
  return [...PLAETZE_VORGABE];
}

/**
 * Places from the form fields `platz0`…`platz2`: known contents, each at most once (except
 * „leer“), at least one filled. Errors name the place.
 */
export function plaetzePruefen(
  werte: readonly string[],
): { ok: true; plaetze: Plaetze } | { ok: false; platz: number; fehler: string } {
  for (let i = 0; i < 3; i++) {
    if (!(FUSS_INHALTE as readonly string[]).includes(werte[i] ?? '')) {
      return { ok: false, platz: i, fehler: 'Wähle einen Inhalt für diesen Platz.' };
    }
  }
  const p = werte.slice(0, 3) as Plaetze;
  for (let i = 1; i < 3; i++) {
    const vorher = p.slice(0, i).indexOf(p[i]!);
    if (p[i] !== 'leer' && vorher >= 0) {
      return {
        ok: false,
        platz: i,
        fehler: `„${FUSS_INHALT_TEXT[p[i]!]}“ steht schon ${PLATZ_TEXT[vorher]!.toLowerCase()}. Jeder Inhalt nur einmal.`,
      };
    }
  }
  if (p.every((x) => x === 'leer')) {
    return { ok: false, platz: 0, fehler: 'Fülle mindestens einen Platz.' };
  }
  return { ok: true, plaetze: p };
}

export interface FussleisteZeile {
  id: string;
  nummer: number;
  kuerzel: string;
  bereich_id: string;
  bereich: string;
  name: string;
  plaetze: Plaetze;
  /** Playlists using it, with their number of slides. */
  playlists: { id: string; name: string; folien: number }[];
}

const SELECT = `
  SELECT f.id, f.nummer, f.bereich_id, b.name AS bereich, f.name, f.plaetze,
         coalesce((SELECT json_agg(json_build_object('id', p.id, 'name', p.name,
                     'folien', (SELECT count(*)::int FROM playlist_folien pf WHERE pf.playlist_id = p.id))
                     ORDER BY p.name)
                     FROM playlists p WHERE p.fussleiste_id = f.id), '[]') AS playlists
    FROM fussleisten f JOIN bereiche b ON b.id = f.bereich_id`;

type Roh = Omit<FussleisteZeile, 'kuerzel' | 'plaetze'> & { plaetze: unknown };
const zeile = (r: Roh): FussleisteZeile => ({
  ...r,
  kuerzel: fussleistenKuerzel(r.nummer),
  plaetze: plaetzeLesen(r.plaetze),
});

export async function listFussleisten(c: PoolClient): Promise<FussleisteZeile[]> {
  const r = await c.query<Roh>(`${SELECT} ORDER BY lower(f.name), f.nummer`);
  return r.rows.map(zeile);
}

export async function getFussleiste(c: PoolClient, id: string): Promise<FussleisteZeile | null> {
  const r = await c.query<Roh>(`${SELECT} WHERE f.id = $1`, [id]);
  return r.rows[0] ? zeile(r.rows[0]) : null;
}

async function nameFrei(c: PoolClient, bereichId: string, name: string, ausser?: string) {
  const r = await c.query(
    'SELECT 1 FROM fussleisten WHERE bereich_id = $1 AND lower(name) = lower($2) AND id IS DISTINCT FROM $3',
    [bereichId, name, ausser ?? null],
  );
  if (r.rowCount) throw new InhaltFehler(`„${name}“ gibt es in diesem Bereich schon.`);
}

export async function createFussleiste(
  c: PoolClient,
  bereichId: string,
  e: { name: string; plaetze: Plaetze },
  von: Handelnd,
  ip: string | null,
): Promise<{ id: string }> {
  const name = namePruefen(e.name, 80);
  await nameFrei(c, bereichId, name);
  const r = await c.query<{ id: string; nummer: number }>(
    `INSERT INTO fussleisten (bereich_id, name, plaetze, erstellt_von)
     VALUES ($1, $2, $3, $4) RETURNING id, nummer`,
    [bereichId, name, JSON.stringify(e.plaetze), von.id],
  );
  const f = r.rows[0]!;
  await writeAudit(c, {
    benutzer: von,
    bereichId,
    modul: 'inhalte',
    aktion: 'fussleiste_angelegt',
    objekt: fussleistenKuerzel(f.nummer),
    ergebnis: 'ok',
    details: { name, plaetze: e.plaetze },
    ip,
  });
  return { id: f.id };
}

export async function updateFussleiste(
  c: PoolClient,
  id: string,
  e: { name: string; plaetze: Plaetze },
  von: Handelnd,
  ip: string | null,
): Promise<void> {
  const alt = await getFussleiste(c, id);
  if (!alt) throw new InhaltFehler('Diese Fußleiste gibt es nicht mehr.');
  const name = namePruefen(e.name, 80);
  await nameFrei(c, alt.bereich_id, name, id);
  await c.query(
    'UPDATE fussleisten SET name = $2, plaetze = $3, geaendert_am = now() WHERE id = $1',
    [id, name, JSON.stringify(e.plaetze)],
  );
  await writeAudit(c, {
    benutzer: von,
    bereichId: alt.bereich_id,
    modul: 'inhalte',
    aktion: 'fussleiste_geaendert',
    objekt: alt.kuerzel,
    ergebnis: 'ok',
    details: {
      vorher: { name: alt.name, plaetze: alt.plaetze },
      nachher: { name, plaetze: e.plaetze },
    },
    ip,
  });
}

/** Copy in the same area, named „… (Kopie)“ (numbered when that exists already). */
export async function copyFussleiste(
  c: PoolClient,
  id: string,
  von: Handelnd,
  ip: string | null,
): Promise<{ id: string }> {
  const alt = await getFussleiste(c, id);
  if (!alt) throw new InhaltFehler('Diese Fußleiste gibt es nicht mehr.');
  const basis = `${alt.name.slice(0, 70)} (Kopie)`;
  let name = basis;
  for (let n = 2; n < 100; n++) {
    const r = await c.query(
      'SELECT 1 FROM fussleisten WHERE bereich_id = $1 AND lower(name) = lower($2)',
      [alt.bereich_id, name],
    );
    if (!r.rowCount) break;
    name = `${basis} ${n}`;
  }
  return createFussleiste(c, alt.bereich_id, { name, plaetze: alt.plaetze }, von, ip);
}

/** Deletes a foot strip no playlist uses. */
export async function deleteFussleiste(
  c: PoolClient,
  id: string,
  von: Handelnd,
  ip: string | null,
): Promise<void> {
  const f = await getFussleiste(c, id);
  if (!f) throw new InhaltFehler('Diese Fußleiste gibt es nicht mehr.');
  if (f.playlists.length > 0) {
    const namen = f.playlists.map((p) => `„${p.name}“`).join(', ');
    throw new InhaltFehler(`Die Fußleiste läuft in ${namen}. Wähle dort zuerst eine andere.`);
  }
  await c.query('DELETE FROM fussleisten WHERE id = $1', [id]);
  await writeAudit(c, {
    benutzer: von,
    bereichId: f.bereich_id,
    modul: 'inhalte',
    aktion: 'fussleiste_geloescht',
    objekt: f.kuerzel,
    ergebnis: 'ok',
    details: { name: f.name },
    ip,
  });
}

/**
 * The foot strip of a playlist (null = none). Only one of the playlist's area; clears the
 * „please check“ mark of the update.
 */
export async function setPlaylistFussleiste(
  c: PoolClient,
  playlistId: string,
  fussleisteId: string | null,
  von: Handelnd,
  ip: string | null,
): Promise<void> {
  const p = await c.query<{
    nummer: number;
    bereich_id: string;
    fussleiste_id: string | null;
  }>('SELECT nummer, bereich_id, fussleiste_id FROM playlists WHERE id = $1', [playlistId]);
  const pl = p.rows[0];
  if (!pl) throw new InhaltFehler('Diese Playlist gibt es nicht mehr.');
  if (fussleisteId) {
    const f = await c.query('SELECT 1 FROM fussleisten WHERE id = $1 AND bereich_id = $2', [
      fussleisteId,
      pl.bereich_id,
    ]);
    if (!f.rowCount) throw new InhaltFehler('Wähle eine Fußleiste aus dem Bereich der Playlist.');
  }
  await c.query(
    `UPDATE playlists SET fussleiste_id = $2, fussleiste_pruefen = false, geaendert_am = now()
      WHERE id = $1`,
    [playlistId, fussleisteId],
  );
  if (pl.fussleiste_id === fussleisteId) return;
  await writeAudit(c, {
    benutzer: von,
    bereichId: pl.bereich_id,
    modul: 'inhalte',
    aktion: 'playlist_fussleiste',
    objekt: playlistKuerzel(pl.nummer),
    ergebnis: 'ok',
    details: { fussleiste: fussleisteId },
    ip,
  });
}

export interface FussleisteWerte {
  name: string;
  plaetze: string[];
  bereich: string;
}

/** Name and places from the form; errors name the field (`name`, `platz0`…`platz2`). */
export function fussleisteAusFormular(
  form: FormData,
):
  | { ok: true; name: string; plaetze: Plaetze; bereich: string }
  | { ok: false; feld: string; fehler: string; werte: FussleisteWerte } {
  const werte: FussleisteWerte = {
    name: String(form.get('name') ?? '').trim(),
    plaetze: [0, 1, 2].map((i) => String(form.get(`platz${i}`) ?? '')),
    bereich: String(form.get('bereich') ?? ''),
  };
  if (!werte.name) return { ok: false, feld: 'name', fehler: 'Gib einen Namen ein.', werte };
  if (werte.name.length > 80) {
    return { ok: false, feld: 'name', fehler: 'Der Name darf höchstens 80 Zeichen haben.', werte };
  }
  const p = plaetzePruefen(werte.plaetze);
  if (!p.ok) return { ok: false, feld: `platz${p.platz}`, fehler: p.fehler, werte };
  return { ok: true, name: werte.name, plaetze: p.plaetze, bereich: werte.bereich };
}

/** Choices of a place for the forms. */
export const FUSS_INHALT_AUSWAHL = FUSS_INHALTE.map((wert) => ({
  wert,
  text: FUSS_INHALT_TEXT[wert],
}));
