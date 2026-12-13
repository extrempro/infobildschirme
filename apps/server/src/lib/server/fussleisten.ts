// Foot strips („Fußleisten“, from 0.88.0, decision 12/2026, variant B): a collection per area;
// a playlist picks one, which stands under all its slides. Three places left to right, each
// with one content; from 0.89.0 up to three texts changing by the clock, in a place or over
// the whole strip. Runs inside the content context (RLS per area).
import {
  FUSS_INHALTE,
  FUSS_SYMBOLE,
  FUSS_TAKTE,
  FUSS_TEXT_MAX,
  fussTextPruefen,
  type FussFormat,
  type FussInhalt,
  type FussSymbol,
  type FussText,
} from '@infobildschirme/manifest';
import type { PoolClient } from 'pg';
import { writeAudit } from './audit.ts';
import type { Handelnd } from './auth/einladungen.ts';
import { InhaltFehler, namePruefen, playlistKuerzel } from './inhalte.ts';

export { FUSS_INHALTE, type FussInhalt };
export type Plaetze = [FussInhalt, FussInhalt, FussInhalt];
export type Aufteilung = 'plaetze' | 'ganz';
export type Takt = (typeof FUSS_TAKTE)[number];

/** What a foot strip shows (stored and in the manifest). */
export interface FussInhaltDaten {
  plaetze: Plaetze;
  aufteilung: Aufteilung;
  texte: FussText[];
  takt_s: Takt;
  lauftext: boolean;
}

export const FUSS_SYMBOL_TEXT: Record<FussSymbol, string> = {
  information: 'Information',
  achtung: 'Achtung',
  einlass: 'Einlass',
  beginn: 'Beginn / Pause',
  kasse: 'Kasse / Karten',
  garderobe: 'Garderobe',
  gastronomie: 'Gastronomie',
  bar: 'Bar',
  wc: 'WC',
  aufzug: 'Aufzug',
  treppe: 'Treppe',
  barrierefrei: 'Barrierefrei',
  handy: 'Handy aus',
  foto: 'Fotografieren verboten',
};
export const FORMAT_TEXT: Record<FussFormat, string> = { quer: 'Querformat', hoch: 'Hochformat' };

export const FUSS_INHALT_TEXT: Record<FussInhalt, string> = {
  logo: 'Logo',
  uhr: 'Uhr und Datum',
  vorstellung: 'Nächste Vorstellung',
  adresse: 'Web-Adresse mit QR-Code',
  text: 'Texte',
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

/** Short content of a strip for lists and choices (from 0.89.0 with the whole strip). */
export function inhaltText(f: Pick<FussInhaltDaten, 'plaetze' | 'aufteilung'>): string {
  return f.aufteilung === 'ganz' ? 'Ganze Leiste: Texte · Uhr' : plaetzeText(f.plaetze);
}

/** The important text still showing on `heute` (local date), if any. */
export function wichtigBis(texte: readonly FussText[], heute: string): string | null {
  const t = texte.find((x) => x.wichtig && x.bis !== null && x.bis >= heute);
  return t?.bis ?? null;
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
  aufteilung: Aufteilung;
  texte: FussText[];
  takt_s: Takt;
  lauftext: boolean;
  /** Playlists using it, with their number of slides and orientation. */
  playlists: {
    id: string;
    name: string;
    folien: number;
    ausrichtung: 'quer' | 'hoch' | 'beides';
  }[];
}

const SELECT = `
  SELECT f.id, f.nummer, f.bereich_id, b.name AS bereich, f.name, f.plaetze, f.aufteilung,
         f.texte, f.takt_s, f.lauftext,
         coalesce((SELECT json_agg(json_build_object('id', p.id, 'name', p.name,
                     'ausrichtung', p.ausrichtung,
                     'folien', (SELECT count(*)::int FROM playlist_folien pf WHERE pf.playlist_id = p.id))
                     ORDER BY p.name)
                     FROM playlists p WHERE p.fussleiste_id = f.id), '[]') AS playlists
    FROM fussleisten f JOIN bereiche b ON b.id = f.bereich_id`;

type Roh = Omit<FussleisteZeile, 'kuerzel' | 'plaetze' | 'texte'> & {
  plaetze: unknown;
  texte: unknown;
};
const zeile = (r: Roh): FussleisteZeile => ({
  ...r,
  kuerzel: fussleistenKuerzel(r.nummer),
  plaetze: plaetzeLesen(r.plaetze),
  texte: texteLesen(r.texte),
});

/** Stored texts; anything broken is left out. */
export function texteLesen(roh: unknown): FussText[] {
  if (!Array.isArray(roh)) return [];
  return roh.slice(0, 3).flatMap((t: unknown) => {
    const x = t as Partial<FussText> | null;
    if (!x || typeof x.text !== 'string' || !x.text || x.text.length > FUSS_TEXT_MAX) return [];
    const symbol = (FUSS_SYMBOLE as readonly unknown[]).includes(x.symbol)
      ? (x.symbol as FussSymbol)
      : null;
    const bis = typeof x.bis === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(x.bis) ? x.bis : null;
    return [{ text: x.text, symbol, wichtig: x.wichtig === true && bis !== null, bis }];
  });
}

/** Formats the strip is shown in: those of the playlists using it; unused = landscape. */
export function formateVon(playlists: readonly { ausrichtung: string }[]): FussFormat[] {
  const f = new Set<FussFormat>();
  for (const p of playlists) {
    if (p.ausrichtung !== 'hoch') f.add('quer');
    if (p.ausrichtung !== 'quer') f.add('hoch');
  }
  return f.size ? (['quer', 'hoch'] as const).filter((x) => f.has(x)) : ['quer'];
}

/** First text that does not fit one of the formats: its position and the message. */
export function texteZuLang(
  d: Pick<FussInhaltDaten, 'aufteilung' | 'texte' | 'lauftext'>,
  formate: readonly FussFormat[],
): { index: number; fehler: string } | null {
  for (const [index, t] of d.texte.entries()) {
    for (const format of formate) {
      const p = fussTextPruefen(t, { format, ganz: d.aufteilung === 'ganz', lauftext: d.lauftext });
      if (p.art === 'zu') {
        const wie = p.zuviel === 1 ? 'etwa 1 Zeichen' : `etwa ${p.zuviel} Zeichen`;
        return {
          index,
          fehler: `Zu lang fürs ${FORMAT_TEXT[format]} (${wie}). Kürze den Text oder teile ihn auf zwei Texte auf.`,
        };
      }
    }
  }
  return null;
}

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
  e: { name: string } & FussInhaltDaten,
  von: Handelnd,
  ip: string | null,
): Promise<{ id: string }> {
  const name = namePruefen(e.name, 80);
  await nameFrei(c, bereichId, name);
  const r = await c.query<{ id: string; nummer: number }>(
    `INSERT INTO fussleisten (bereich_id, name, plaetze, aufteilung, texte, takt_s, lauftext, erstellt_von)
     VALUES ($1, $2, $3, $4, $5, $6, $7, $8) RETURNING id, nummer`,
    [
      bereichId,
      name,
      JSON.stringify(e.plaetze),
      e.aufteilung,
      JSON.stringify(e.texte),
      e.takt_s,
      e.lauftext,
      von.id,
    ],
  );
  const f = r.rows[0]!;
  await writeAudit(c, {
    benutzer: von,
    bereichId,
    modul: 'inhalte',
    aktion: 'fussleiste_angelegt',
    objekt: fussleistenKuerzel(f.nummer),
    ergebnis: 'ok',
    details: { name, ...inhalt(e) },
    ip,
  });
  return { id: f.id };
}

const inhalt = (e: FussInhaltDaten): FussInhaltDaten => ({
  plaetze: e.plaetze,
  aufteilung: e.aufteilung,
  texte: e.texte,
  takt_s: e.takt_s,
  lauftext: e.lauftext,
});

export async function updateFussleiste(
  c: PoolClient,
  id: string,
  e: { name: string } & FussInhaltDaten,
  von: Handelnd,
  ip: string | null,
): Promise<void> {
  const alt = await getFussleiste(c, id);
  if (!alt) throw new InhaltFehler('Diese Fußleiste gibt es nicht mehr.');
  const name = namePruefen(e.name, 80);
  await nameFrei(c, alt.bereich_id, name, id);
  // the texts have to fit every format a playlist shows the strip in
  const zuLang = texteZuLang(e, formateVon(alt.playlists));
  if (zuLang) throw new InhaltFehler(zuLang.fehler);
  await c.query(
    `UPDATE fussleisten SET name = $2, plaetze = $3, aufteilung = $4, texte = $5, takt_s = $6,
            lauftext = $7, geaendert_am = now() WHERE id = $1`,
    [
      id,
      name,
      JSON.stringify(e.plaetze),
      e.aufteilung,
      JSON.stringify(e.texte),
      e.takt_s,
      e.lauftext,
    ],
  );
  await writeAudit(c, {
    benutzer: von,
    bereichId: alt.bereich_id,
    modul: 'inhalte',
    aktion: 'fussleiste_geaendert',
    objekt: alt.kuerzel,
    ergebnis: 'ok',
    details: {
      vorher: { name: alt.name, ...inhalt(alt) },
      nachher: { name, ...inhalt(e) },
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
  return createFussleiste(c, alt.bereich_id, { name, ...inhalt(alt) }, von, ip);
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
    ausrichtung: string;
  }>('SELECT nummer, bereich_id, fussleiste_id, ausrichtung FROM playlists WHERE id = $1', [
    playlistId,
  ]);
  const pl = p.rows[0];
  if (!pl) throw new InhaltFehler('Diese Playlist gibt es nicht mehr.');
  if (fussleisteId) {
    const f = await getFussleiste(c, fussleisteId);
    if (!f || f.bereich_id !== pl.bereich_id) {
      throw new InhaltFehler('Wähle eine Fußleiste aus dem Bereich der Playlist.');
    }
    // its texts have to fit the formats of this playlist too (from 0.89.0)
    const zuLang = texteZuLang(f, formateVon([pl]));
    if (zuLang) {
      throw new InhaltFehler(
        `Text ${zuLang.index + 1} der Fußleiste „${f.name}“: ${zuLang.fehler.replace('Kürze den Text oder teile ihn auf zwei Texte auf.', 'Kürze ihn unter Inhalte › Fußleisten.')}`,
      );
    }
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
  aufteilung: string;
  takt_s: string;
  lauftext: boolean;
  texte: { text: string; symbol: string; wichtig: boolean; bis: string }[];
}

type Fehler = { ok: false; feld: string; fehler: string; werte: FussleisteWerte };

/** Form values of a stored strip (three text rows, empty ones blank). */
export function fussleisteWerte(
  f: { name: string } & FussInhaltDaten,
  bereich = '',
): FussleisteWerte {
  return {
    name: f.name,
    plaetze: [...f.plaetze],
    bereich,
    aufteilung: f.aufteilung,
    takt_s: String(f.takt_s),
    lauftext: f.lauftext,
    texte: [0, 1, 2].map((i) => {
      const t = f.texte[i];
      return {
        text: t?.text ?? '',
        symbol: t?.symbol ?? '',
        wichtig: t?.wichtig ?? false,
        bis: t?.bis ?? '',
      };
    }),
  };
}

/**
 * Name, places and texts from the form; errors name the field (`name`, `platz0`…`platz2`,
 * `text0`…`text2`, `bis0`…). Texts have to fit the given formats; „Gilt bis“ is checked
 * against `heute` (local date).
 */
export function fussleisteAusFormular(
  form: FormData,
  o: { formate: readonly FussFormat[]; heute: string } = { formate: ['quer'], heute: '1970-01-01' },
): ({ ok: true; name: string; bereich: string } & FussInhaltDaten) | Fehler {
  const werte: FussleisteWerte = {
    name: String(form.get('name') ?? '').trim(),
    plaetze: [0, 1, 2].map((i) => String(form.get(`platz${i}`) ?? '')),
    bereich: String(form.get('bereich') ?? ''),
    aufteilung: String(form.get('aufteilung') ?? 'plaetze'),
    takt_s: String(form.get('takt_s') ?? '10'),
    lauftext: form.get('lauftext') === 'on',
    texte: [0, 1, 2].map((i) => ({
      text: String(form.get(`text${i}`) ?? '').trim(),
      symbol: String(form.get(`symbol${i}`) ?? ''),
      wichtig: form.get(`wichtig${i}`) === 'on',
      bis: String(form.get(`bis${i}`) ?? ''),
    })),
  };
  const fehler = (feld: string, text: string): Fehler => ({ ok: false, feld, fehler: text, werte });
  if (!werte.name) return fehler('name', 'Gib einen Namen ein.');
  if (werte.name.length > 80) return fehler('name', 'Der Name darf höchstens 80 Zeichen haben.');
  if (werte.aufteilung !== 'plaetze' && werte.aufteilung !== 'ganz') {
    return fehler('aufteilung', 'Wähle eine Aufteilung.');
  }
  const aufteilung: Aufteilung = werte.aufteilung;
  const takt = Number(werte.takt_s) as Takt;
  if (!FUSS_TAKTE.includes(takt)) return fehler('takt_s', 'Wähle eine Dauer je Text.');

  // places (with „ganz“ they stay as stored, but are not checked for content)
  let plaetze: Plaetze;
  if (aufteilung === 'plaetze') {
    const p = plaetzePruefen(werte.plaetze);
    if (!p.ok) return fehler(`platz${p.platz}`, p.fehler);
    plaetze = p.plaetze;
  } else {
    plaetze = plaetzeLesen(werte.plaetze);
  }

  // texts: empty rows are left out
  const texte: FussText[] = [];
  for (const [i, t] of werte.texte.entries()) {
    if (!t.text) {
      if (t.wichtig || t.bis) return fehler(`text${i}`, 'Gib einen Text ein oder leere die Zeile.');
      continue;
    }
    if (t.text.length > FUSS_TEXT_MAX) {
      return fehler(`text${i}`, `Höchstens ${FUSS_TEXT_MAX} Zeichen.`);
    }
    if (t.symbol && !(FUSS_SYMBOLE as readonly string[]).includes(t.symbol)) {
      return fehler(`symbol${i}`, 'Wähle ein Symbol aus der Liste.');
    }
    if (t.bis && (!/^\d{4}-\d{2}-\d{2}$/.test(t.bis) || Number.isNaN(Date.parse(t.bis)))) {
      return fehler(`bis${i}`, 'Gib ein Datum ein.');
    }
    if (t.bis && t.bis < o.heute) return fehler(`bis${i}`, 'Das Datum liegt in der Vergangenheit.');
    if (t.wichtig && !t.bis) {
      return fehler(
        `bis${i}`,
        'Ein wichtiger Text braucht „Gilt bis“, damit er nicht vergessen stehen bleibt.',
      );
    }
    texte.push({
      text: t.text,
      symbol: (t.symbol || null) as FussSymbol | null,
      wichtig: t.wichtig,
      bis: t.bis || null,
    });
  }
  if (werte.texte.filter((t) => t.text && t.wichtig).length > 1) {
    const i = werte.texte.findLastIndex((t) => t.text && t.wichtig);
    return fehler(`text${i}`, 'Nur ein Text kann wichtig sein.');
  }
  const mitPlatz = aufteilung === 'ganz' || plaetze.includes('text');
  if (aufteilung === 'ganz' && texte.length === 0) {
    return fehler('text0', 'Gib mindestens einen Text ein – die ganze Leiste zeigt Texte.');
  }
  if (aufteilung === 'plaetze' && plaetze.includes('text') && texte.length === 0) {
    return fehler('text0', 'Gib einen Text ein oder wähle für den Platz „Texte“ etwas anderes.');
  }
  // a normal text needs a place; an important one always takes the whole strip
  if (!mitPlatz && texte.some((t) => !t.wichtig)) {
    const i = werte.texte.findIndex((t) => t.text && !t.wichtig);
    return fehler(
      `text${i}`,
      'Wähle einen Platz „Texte“ oder die ganze Leiste – sonst erscheint der Text nicht.',
    );
  }
  const daten = { plaetze, aufteilung, texte, takt_s: takt, lauftext: werte.lauftext };
  const zuLang = texteZuLang(daten, o.formate);
  if (zuLang) {
    // the position among the filled rows → the row of the form
    const zeile = werte.texte.map((t, i) => (t.text ? i : -1)).filter((i) => i >= 0)[zuLang.index]!;
    return fehler(`text${zeile}`, zuLang.fehler);
  }
  return { ok: true, name: werte.name, bereich: werte.bereich, ...daten };
}

/** Choices of a place for the forms. */
export const FUSS_INHALT_AUSWAHL = FUSS_INHALTE.map((wert) => ({
  wert,
  text: FUSS_INHALT_TEXT[wert],
}));
export const FUSS_SYMBOL_AUSWAHL = FUSS_SYMBOLE.map((wert) => ({
  wert,
  text: FUSS_SYMBOL_TEXT[wert],
}));

/** Default contents of a new strip. */
export const FUSS_VORGABE: FussInhaltDaten = {
  plaetze: ['logo', 'vorstellung', 'uhr'],
  aufteilung: 'plaetze',
  texte: [],
  takt_s: 10,
  lauftext: false,
};
