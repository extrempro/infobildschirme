// Notes („Hinweise“, from 0.76.0): short texts with an optional symbol and a last day, which
// the staff put into playlists the editors released for it – between the other slides. Stored
// as template slides `hinweis`. Works in the content context of editors and in the context of
// the role „Hinweise schreiben“ (RLS: released playlists and notes only).
import {
  AUSRICHTUNGEN,
  HINWEIS_TEXT_MAX,
  HINWEIS_TITEL_MAX,
  SENKRECHT,
  SYMBOLE,
  type Ausrichtung,
  type Senkrecht,
  type Symbol,
} from '@infobildschirme/manifest';
import type { PoolClient } from 'pg';
import { z } from 'zod';
import { writeAudit } from './audit.ts';
import type { Handelnd } from './auth/einladungen.ts';
import { funktionPruefen, InhaltFehler, playlistKuerzel } from './inhalte.ts';

/** How long a note stands (fixed; the editors decide how often via the playlist). */
export const HINWEIS_DAUER_MS = 10_000;
/** Longest time a note may run ahead (days from today). */
export const HINWEIS_TAGE_MAX = 366;

export const SYMBOL_NAME: Record<Symbol, string> = {
  garderobe: 'Garderobe',
  gastronomie: 'Gastronomie',
  bar: 'Bar',
  information: 'Information',
  wc: 'WC',
  aufzug: 'Aufzug',
};

/** Settings of a note as stored (and read by the manifest). */
export const hinweisSchema = z.object({
  titel: z.string().min(1).max(HINWEIS_TITEL_MAX),
  text: z.string().min(1).max(HINWEIS_TEXT_MAX).nullable(),
  symbol: z.enum(SYMBOLE).nullable(),
  bis: z.iso.date(),
  // from 0.86.0; stored notes without them read as before
  ausrichtung: z.enum(AUSRICHTUNGEN).default('links'),
  senkrecht: z.enum(SENKRECHT).default('mitte'),
});
export type Hinweis = z.infer<typeof hinweisSchema>;

/** Today in the time zone of the schedules (YYYY-MM-DD). */
export function heuteOrt(jetzt = new Date()): string {
  return new Intl.DateTimeFormat('sv-SE', { timeZone: 'Europe/Berlin' }).format(jetzt);
}

/** Adds days to a date (YYYY-MM-DD, calendar arithmetic in UTC). */
export function plusTage(datum: string, tage: number): string {
  const d = new Date(`${datum}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + tage);
  return d.toISOString().slice(0, 10);
}

export type HinweisWerte = {
  titel: string;
  text: string;
  symbol: string;
  bis: string;
  ausrichtung: string;
  senkrecht: string;
};

/** Checks the form; errors name the field and say what to do. */
export function hinweisPruefen(
  form: FormData,
  heute = heuteOrt(),
):
  | { ok: true; hinweis: Hinweis }
  | { ok: false; feld: keyof HinweisWerte; fehler: string; werte: HinweisWerte } {
  const werte: HinweisWerte = {
    titel: String(form.get('titel') ?? '').trim(),
    text: String(form.get('text') ?? '').trim(),
    symbol: String(form.get('symbol') ?? ''),
    bis: String(form.get('bis') ?? ''),
    ausrichtung: String(form.get('ausrichtung') ?? 'links'),
    senkrecht: String(form.get('senkrecht') ?? 'mitte'),
  };
  const fehler = (feld: keyof HinweisWerte, text: string) =>
    ({ ok: false, feld, fehler: text, werte }) as const;
  if (!werte.titel) return fehler('titel', 'Gib einen Titel ein.');
  if (werte.titel.length > HINWEIS_TITEL_MAX) {
    return fehler('titel', `Der Titel darf höchstens ${HINWEIS_TITEL_MAX} Zeichen haben.`);
  }
  if (werte.text.length > HINWEIS_TEXT_MAX) {
    return fehler('text', `Der Text darf höchstens ${HINWEIS_TEXT_MAX} Zeichen haben.`);
  }
  if (werte.symbol && !(SYMBOLE as readonly string[]).includes(werte.symbol)) {
    return fehler('symbol', 'Wähle ein Symbol aus der Liste.');
  }
  if (!z.iso.date().safeParse(werte.bis).success) {
    return fehler('bis', 'Gib an, bis wann der Hinweis gilt.');
  }
  if (werte.bis < heute) return fehler('bis', '„Gilt bis“ darf nicht vor heute liegen.');
  if (!(AUSRICHTUNGEN as readonly string[]).includes(werte.ausrichtung)) {
    return fehler('ausrichtung', 'Wähle eine Ausrichtung.');
  }
  if (!(SENKRECHT as readonly string[]).includes(werte.senkrecht)) {
    return fehler('senkrecht', 'Wähle eine Ausrichtung.');
  }
  if (werte.bis > plusTage(heute, HINWEIS_TAGE_MAX)) {
    return fehler('bis', 'Ein Hinweis gilt höchstens ein Jahr.');
  }
  return {
    ok: true,
    hinweis: {
      titel: werte.titel,
      text: werte.text || null,
      symbol: (werte.symbol || null) as Symbol | null,
      bis: werte.bis,
      ausrichtung: werte.ausrichtung as Ausrichtung,
      senkrecht: werte.senkrecht as Senkrecht,
    },
  };
}

export interface HinweisZeile extends Hinweis {
  id: string;
  playlist_id: string;
  position: number;
}

export interface HinweisPlaylist {
  id: string;
  name: string;
  kuerzel: string;
  bereich: string;
  bereich_id: string;
  folien: number;
  hinweise: HinweisZeile[];
}

const lesen = (e: unknown): Hinweis | null => {
  const h = hinweisSchema.safeParse(e);
  return h.success ? h.data : null;
};

/** Playlists released for notes that the person sees, with their notes (newest last). */
export async function hinweisPlaylists(c: PoolClient): Promise<HinweisPlaylist[]> {
  const p = await c.query<{
    id: string;
    name: string;
    nummer: number;
    bereich: string;
    bereich_id: string;
    folien: number;
  }>(
    `SELECT p.id, p.name, p.nummer, b.name AS bereich, p.bereich_id,
            (SELECT count(*)::int FROM playlist_folien pf WHERE pf.playlist_id = p.id) AS folien
       FROM playlists p JOIN bereiche b ON b.id = p.bereich_id
      WHERE p.hinweise AND 'hinweise' = ANY (b.funktionen)
      ORDER BY b.name, p.name`,
  );
  const h = await c.query<{
    id: string;
    playlist_id: string;
    position: number;
    einstellungen: unknown;
  }>(
    `SELECT f.id, pf.playlist_id, pf.position, f.einstellungen
       FROM folien f JOIN playlist_folien pf ON pf.folie_id = f.id
      WHERE f.art = 'vorlage' AND f.vorlage = 'hinweis' AND pf.playlist_id = ANY ($1::uuid[])
      ORDER BY pf.position`,
    [p.rows.map((x) => x.id)],
  );
  return p.rows.map((x) => ({
    id: x.id,
    name: x.name,
    kuerzel: playlistKuerzel(x.nummer),
    bereich: x.bereich,
    bereich_id: x.bereich_id,
    folien: x.folien,
    hinweise: h.rows.flatMap((y) => {
      const daten = y.playlist_id === x.id ? lesen(y.einstellungen) : null;
      return daten
        ? [{ id: y.id, playlist_id: y.playlist_id, position: y.position, ...daten }]
        : [];
    }),
  }));
}

export interface HinweisVoll extends HinweisZeile {
  playlist: string;
  playlist_kuerzel: string;
  bereich_id: string;
}

export async function getHinweis(c: PoolClient, id: string): Promise<HinweisVoll | null> {
  const r = await c.query<{
    id: string;
    playlist_id: string;
    position: number;
    einstellungen: unknown;
    playlist: string;
    nummer: number;
    bereich_id: string;
  }>(
    `SELECT f.id, pf.playlist_id, pf.position, f.einstellungen, p.name AS playlist, p.nummer,
            f.bereich_id
       FROM folien f JOIN playlist_folien pf ON pf.folie_id = f.id
       JOIN playlists p ON p.id = pf.playlist_id
      WHERE f.id = $1 AND f.art = 'vorlage' AND f.vorlage = 'hinweis'`,
    [id],
  );
  const x = r.rows[0];
  const daten = x ? lesen(x.einstellungen) : null;
  if (!x || !daten) return null;
  return {
    id: x.id,
    playlist_id: x.playlist_id,
    position: x.position,
    playlist: x.playlist,
    playlist_kuerzel: playlistKuerzel(x.nummer),
    bereich_id: x.bereich_id,
    ...daten,
  };
}

async function protokoll(
  c: PoolClient,
  bereichId: string,
  aktion: 'hinweis_angelegt' | 'hinweis_geaendert' | 'hinweis_geloescht',
  playlist: string,
  details: Record<string, unknown>,
  von: Handelnd,
  ip: string | null,
) {
  await writeAudit(c, {
    benutzer: von,
    bereichId,
    modul: 'inhalte',
    aktion,
    objekt: playlist,
    ergebnis: 'ok',
    details,
    ip,
  });
}

/** Puts a new note at the end of a released playlist. */
export async function hinweisAnlegen(
  c: PoolClient,
  playlistId: string,
  h: Hinweis,
  von: Handelnd,
  ip: string | null,
): Promise<string> {
  const p = await c.query<{ nummer: number; bereich_id: string; hinweise: boolean }>(
    'SELECT nummer, bereich_id, hinweise FROM playlists WHERE id = $1',
    [playlistId],
  );
  const pl = p.rows[0];
  if (!pl) throw new InhaltFehler('Diese Playlist gibt es nicht mehr.');
  if (!pl.hinweise) {
    throw new InhaltFehler('Diese Playlist ist nicht für Hinweise freigegeben.');
  }
  await funktionPruefen(c, pl.bereich_id, 'hinweise');
  const f = await c.query<{ id: string }>(
    `INSERT INTO folien (bereich_id, art, vorlage, einstellungen, dauer_ms)
     VALUES ($1, 'vorlage', 'hinweis', $2, $3) RETURNING id`,
    [pl.bereich_id, JSON.stringify(h), HINWEIS_DAUER_MS],
  );
  const id = f.rows[0]!.id;
  await c.query(
    `INSERT INTO playlist_folien (playlist_id, folie_id, bereich_id, position)
     SELECT $1, $2, $3, coalesce(max(position) + 1, 0) FROM playlist_folien WHERE playlist_id = $1`,
    [playlistId, id, pl.bereich_id],
  );
  await protokoll(c, pl.bereich_id, 'hinweis_angelegt', playlistKuerzel(pl.nummer), h, von, ip);
  return id;
}

export async function hinweisAendern(
  c: PoolClient,
  id: string,
  h: Hinweis,
  von: Handelnd,
  ip: string | null,
): Promise<void> {
  const alt = await getHinweis(c, id);
  if (!alt) throw new InhaltFehler('Diesen Hinweis gibt es nicht mehr.');
  await c.query('UPDATE folien SET einstellungen = $2 WHERE id = $1', [id, JSON.stringify(h)]);
  const vorher = { titel: alt.titel, text: alt.text, symbol: alt.symbol, bis: alt.bis };
  await protokoll(
    c,
    alt.bereich_id,
    'hinweis_geaendert',
    alt.playlist_kuerzel,
    { vorher, nachher: h },
    von,
    ip,
  );
}

export async function hinweisLoeschen(
  c: PoolClient,
  id: string,
  von: Handelnd,
  ip: string | null,
): Promise<void> {
  const alt = await getHinweis(c, id);
  if (!alt) throw new InhaltFehler('Diesen Hinweis gibt es nicht mehr.');
  await c.query('DELETE FROM folien WHERE id = $1', [id]);
  await c.query('SELECT hinweise_luecke_schliessen($1)', [alt.playlist_id]);
  await protokoll(
    c,
    alt.bereich_id,
    'hinweis_geloescht',
    alt.playlist_kuerzel,
    { titel: alt.titel },
    von,
    ip,
  );
}
