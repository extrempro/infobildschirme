// Notes („Hinweise“, spec 7.4, from 0.98.0): short texts of the staff with a symbol that run
// at places (groups) – as a band above the foot strip or as a slide of their own, whatever
// playlist runs – from „ab“ until „bis“. Editors may use every group of their area; the role
// „Hinweise schreiben“ only groups the editors released (RLS, migration 0059).
import {
  HINWEIS_TEXT_MAX,
  HINWEIS_TITEL_MAX,
  SYMBOLE,
  type Symbol,
} from '@infobildschirme/manifest';
import { nachDatum, ortsMitternacht, ortszeit } from '@infobildschirme/schedule';
import type { PoolClient } from 'pg';
import { z } from 'zod';
import { writeAudit } from './audit.ts';
import type { Handelnd } from './auth/einladungen.ts';
import { bisText } from '../hinweis-text.ts';
import { funktionPruefen, InhaltFehler } from './inhalte.ts';

export const ZEITZONE = 'Europe/Berlin';
export const HINWEIS_ARTEN = ['band', 'folie'] as const;
export type HinweisArt = (typeof HINWEIS_ARTEN)[number];
export const ART_NAME: Record<HinweisArt, string> = { band: 'Band', folie: 'Folie' };
/** Longest time a note may run (days from its start) and lie ahead. */
export const HINWEIS_TAGE_MAX = 366;
/** At most this many notes at the same time in one group (the band changes between them). */
export const HINWEISE_JE_GRUPPE = 3;
/** Templates per area. */
export const VORLAGEN_MAX = 12;
/** Ended notes stay in the list this long, then the worker removes them. */
export const AUFBEWAHRUNG_TAGE = 30;

export const SYMBOL_NAME: Record<Symbol, string> = {
  garderobe: 'Garderobe',
  gastronomie: 'Gastronomie',
  bar: 'Bar',
  information: 'Information',
  wc: 'WC',
  aufzug: 'Aufzug',
};

export const ENDEN = ['heute', 'morgen', 'woche', 'datum'] as const;
export type Ende = (typeof ENDEN)[number];
export const ENDE_NAME: Record<Ende, string> = {
  heute: 'Heute',
  morgen: 'Morgen',
  woche: '1 Woche',
  datum: 'Datum wählen',
};

/** Moment of a local date and time (HH:MM) in the schedules' time zone. */
export function ortsZeitpunkt(datum: string, uhrzeit: string): Date {
  const [h, m] = uhrzeit.split(':').map(Number);
  const minute = (h ?? 0) * 60 + (m ?? 0);
  let t = ortsMitternacht(datum, ZEITZONE).getTime() + minute * 60_000;
  // On the days the clock changes the local minute differs by an hour.
  const o = ortszeit(new Date(t), ZEITZONE);
  if (o.datum === datum && o.minute !== minute) t += (minute - o.minute) * 60_000;
  return new Date(t);
}

/** Local date (YYYY-MM-DD) and time (HH:MM) of a moment. */
export function ortsDatum(zeitpunkt: Date): { datum: string; uhrzeit: string } {
  const o = ortszeit(zeitpunkt, ZEITZONE);
  const h = String(Math.floor(o.minute / 60)).padStart(2, '0');
  const m = String(o.minute % 60).padStart(2, '0');
  return { datum: o.datum, uhrzeit: `${h}:${m}` };
}

/** End of a local day (= midnight after it). */
export function tagesEnde(datum: string): Date {
  return ortsMitternacht(nachDatum(datum, 1), ZEITZONE);
}

/** Moment a choice „bis“ stands for, seen from `jetzt`. */
export function endeFuer(ende: Ende, jetzt: Date, datum = ''): Date | null {
  const heute = ortszeit(jetzt, ZEITZONE).datum;
  if (ende === 'heute') return tagesEnde(heute);
  if (ende === 'morgen') return tagesEnde(nachDatum(heute, 1));
  if (ende === 'woche') return tagesEnde(nachDatum(heute, 7));
  return z.iso.date().safeParse(datum).success ? tagesEnde(datum) : null;
}

/** Choices for „bis“ with their words, seen from now (the form's radio buttons). */
export function endeTexte(jetzt = new Date()): Record<Ende, { label: string; wort: string }> {
  const ohneBis = (d: Date | null) => (d ? bisText(d, jetzt).replace(/^bis /, '') : '');
  const woche = ohneBis(endeFuer('woche', jetzt));
  return {
    heute: { label: 'Heute (bis 24 Uhr)', wort: ohneBis(endeFuer('heute', jetzt)) },
    morgen: { label: 'Morgen', wort: ohneBis(endeFuer('morgen', jetzt)) },
    woche: { label: `1 Woche (${woche.replace(/ 24 Uhr$/, '')})`, wort: woche },
    datum: { label: 'Datum wählen', wort: '' },
  };
}

export interface HinweisDaten {
  titel: string;
  text: string | null;
  symbol: Symbol | null;
  art: HinweisArt;
  gruppen: string[];
  ab: Date;
  bis: Date;
}

export type HinweisWerte = {
  titel: string;
  text: string;
  symbol: string;
  art: string;
  gruppen: string[];
  /** „sofort“, „zeit“ or (running note) „laeuft“ – the start stays. */
  start: string;
  ab_datum: string;
  ab_zeit: string;
  ende: string;
  bis_datum: string;
};

export type HinweisFeld = Exclude<keyof HinweisWerte, 'ab_zeit'>;

/**
 * Checks the form. `laeuftSeit`: start of a running note being changed (its start stays).
 * Errors name the field and say what to do.
 */
export function hinweisPruefen(
  form: FormData,
  jetzt = new Date(),
  laeuftSeit: Date | null = null,
):
  | { ok: true; hinweis: HinweisDaten }
  | { ok: false; feld: HinweisFeld; fehler: string; werte: HinweisWerte } {
  const werte: HinweisWerte = {
    titel: String(form.get('titel') ?? '')
      .trim()
      .replace(/\s+/g, ' '),
    text: String(form.get('text') ?? '').trim(),
    symbol: String(form.get('symbol') ?? ''),
    art: String(form.get('art') ?? 'band'),
    gruppen: form.getAll('gruppe').map(String),
    start: laeuftSeit ? 'laeuft' : String(form.get('start') ?? 'sofort'),
    ab_datum: String(form.get('ab_datum') ?? ''),
    ab_zeit: String(form.get('ab_zeit') ?? ''),
    ende: String(form.get('ende') ?? 'heute'),
    bis_datum: String(form.get('bis_datum') ?? ''),
  };
  const fehler = (feld: HinweisFeld, text: string) =>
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
  if (werte.gruppen.length === 0 || werte.gruppen.some((g) => !z.uuid().safeParse(g).success)) {
    return fehler('gruppen', 'Wähle mindestens einen Ort, an dem der Hinweis erscheint.');
  }
  if (!(HINWEIS_ARTEN as readonly string[]).includes(werte.art)) {
    return fehler('art', 'Wähle, wie der Hinweis erscheint.');
  }
  let ab: Date;
  if (laeuftSeit) ab = laeuftSeit;
  else if (werte.start === 'sofort') ab = jetzt;
  else if (werte.start === 'zeit') {
    if (!z.iso.date().safeParse(werte.ab_datum).success) {
      return fehler('ab_datum', 'Gib an, ab welchem Tag der Hinweis erscheint.');
    }
    if (!/^([01]\d|2[0-3]):[0-5]\d$/.test(werte.ab_zeit)) {
      return fehler('ab_datum', 'Gib an, ab welcher Uhrzeit der Hinweis erscheint.');
    }
    ab = ortsZeitpunkt(werte.ab_datum, werte.ab_zeit);
    if (ab.getTime() < jetzt.getTime() - 60_000) {
      return fehler('ab_datum', 'Der Beginn liegt in der Vergangenheit. Wähle „Ab sofort“.');
    }
    if (ab.getTime() > jetzt.getTime() + HINWEIS_TAGE_MAX * 86_400_000) {
      return fehler('ab_datum', 'Ein Hinweis beginnt höchstens ein Jahr im Voraus.');
    }
  } else return fehler('start', 'Wähle, ab wann der Hinweis erscheint.');
  if (!(ENDEN as readonly string[]).includes(werte.ende)) {
    return fehler('ende', 'Wähle, bis wann der Hinweis erscheint.');
  }
  // „Heute/Morgen/1 Woche“ count from the start for a planned note.
  const bezug = ab.getTime() > jetzt.getTime() ? ab : jetzt;
  const bis = endeFuer(werte.ende as Ende, bezug, werte.bis_datum);
  if (!bis) return fehler('bis_datum', 'Wähle den letzten Tag, an dem der Hinweis erscheint.');
  if (bis.getTime() <= Math.max(ab.getTime(), jetzt.getTime())) {
    return fehler('bis_datum', 'Der letzte Tag liegt vor dem Beginn. Wähle einen späteren Tag.');
  }
  if (bis.getTime() - ab.getTime() > HINWEIS_TAGE_MAX * 86_400_000) {
    return fehler('bis_datum', 'Ein Hinweis läuft höchstens ein Jahr.');
  }
  return {
    ok: true,
    hinweis: {
      titel: werte.titel,
      text: werte.text || null,
      symbol: (werte.symbol || null) as Symbol | null,
      art: werte.art as HinweisArt,
      gruppen: [...new Set(werte.gruppen)],
      ab,
      bis,
    },
  };
}

export type HinweisStatus = 'laeuft' | 'geplant' | 'abgelaufen';

export function statusVon(h: { ab: Date; bis: Date }, jetzt = new Date()): HinweisStatus {
  if (h.bis.getTime() <= jetzt.getTime()) return 'abgelaufen';
  return h.ab.getTime() > jetzt.getTime() ? 'geplant' : 'laeuft';
}

export interface HinweisOrt {
  id: string;
  name: string;
  quer: number;
  hoch: number;
  /** Released for the staff (role „Hinweise schreiben“). */
  freigegeben: boolean;
}

export interface HinweisBereich {
  id: string;
  name: string;
  gruppen: HinweisOrt[];
}

/** Groups the person may show notes in, by area (areas with the function „Hinweise“). */
export async function hinweisOrte(c: PoolClient): Promise<HinweisBereich[]> {
  const g = await c.query<{
    id: string;
    name: string;
    hinweise: boolean;
    bereich_id: string;
    bereich: string;
  }>(
    `SELECT g.id, g.name, g.hinweise, g.bereich_id, b.name AS bereich
       FROM gruppen g JOIN bereiche b ON b.id = g.bereich_id
      WHERE 'hinweise' = ANY (b.funktionen) AND b.archiviert_am IS NULL
        AND (g.hinweise OR g.bereich_id = ANY (app_bereiche()))
      ORDER BY b.name, g.name`,
  );
  const n = await c.query<{ gruppe_id: string; quer: number; hoch: number }>(
    'SELECT gruppe_id, quer, hoch FROM hinweis_bildschirme($1::uuid[])',
    [g.rows.map((x) => x.id)],
  );
  const zahl = new Map(n.rows.map((x) => [x.gruppe_id, x]));
  const bereiche = new Map<string, HinweisBereich>();
  for (const x of g.rows) {
    const b = bereiche.get(x.bereich_id) ?? { id: x.bereich_id, name: x.bereich, gruppen: [] };
    b.gruppen.push({
      id: x.id,
      name: x.name,
      quer: zahl.get(x.id)?.quer ?? 0,
      hoch: zahl.get(x.id)?.hoch ?? 0,
      freigegeben: x.hinweise,
    });
    bereiche.set(x.bereich_id, b);
  }
  return [...bereiche.values()];
}

export interface HinweisEintrag {
  id: string;
  bereich_id: string;
  titel: string;
  text: string | null;
  symbol: Symbol | null;
  art: HinweisArt;
  ab: Date;
  bis: Date;
  gruppen: { id: string; name: string }[];
  /** Screens the note appears on (in landscape and portrait). */
  bildschirme: number;
  status: HinweisStatus;
}

interface HinweisRoh {
  id: string;
  bereich_id: string;
  titel: string;
  text: string | null;
  symbol: Symbol | null;
  art: HinweisArt;
  ab: Date;
  bis: Date;
  gruppen: { id: string; name: string }[] | null;
}

const ROH = `SELECT h.id, h.bereich_id, h.titel, h.text, h.symbol, h.art, h.ab, h.bis,
         (SELECT json_agg(json_build_object('id', g.id, 'name', g.name) ORDER BY g.name)
            FROM hinweis_gruppen hg JOIN gruppen g ON g.id = hg.gruppe_id
           WHERE hg.hinweis_id = h.id) AS gruppen
    FROM hinweise h`;

async function eintraege(c: PoolClient, roh: HinweisRoh[], jetzt: Date): Promise<HinweisEintrag[]> {
  const ids = [...new Set(roh.flatMap((h) => (h.gruppen ?? []).map((g) => g.id)))];
  const n = await c.query<{ gruppe_id: string; quer: number; hoch: number }>(
    'SELECT gruppe_id, quer, hoch FROM hinweis_bildschirme($1::uuid[])',
    [ids],
  );
  const zahl = new Map(n.rows.map((x) => [x.gruppe_id, x.quer + x.hoch]));
  return roh.map((h) => ({
    ...h,
    gruppen: h.gruppen ?? [],
    bildschirme: (h.gruppen ?? []).reduce((s, g) => s + (zahl.get(g.id) ?? 0), 0),
    status: statusVon(h, jetzt),
  }));
}

/** All notes the person sees: running (soonest end first), planned, ended (newest first). */
export async function hinweiseLaden(
  c: PoolClient,
  jetzt = new Date(),
): Promise<Record<HinweisStatus, HinweisEintrag[]>> {
  const r = await c.query<HinweisRoh>(`${ROH} ORDER BY h.bis, h.ab, h.titel`);
  const alle = await eintraege(c, r.rows, jetzt);
  return {
    laeuft: alle.filter((h) => h.status === 'laeuft'),
    geplant: alle
      .filter((h) => h.status === 'geplant')
      .sort((a, b) => a.ab.getTime() - b.ab.getTime()),
    abgelaufen: alle
      .filter((h) => h.status === 'abgelaufen')
      .sort((a, b) => b.bis.getTime() - a.bis.getTime()),
  };
}

export async function hinweisLaden(
  c: PoolClient,
  id: string,
  jetzt = new Date(),
): Promise<HinweisEintrag | null> {
  const r = await c.query<HinweisRoh>(`${ROH} WHERE h.id = $1`, [id]);
  return (await eintraege(c, r.rows, jetzt))[0] ?? null;
}

/** Form values of a stored note (to change it, or to show it again from an ended one). */
export function werteVon(h: HinweisEintrag, jetzt = new Date()): HinweisWerte {
  const ab = ortsDatum(h.ab);
  // „bis“ is the midnight after the last day; the last day is the one before.
  const letzter = ortsDatum(new Date(h.bis.getTime() - 1));
  const laeuft = h.status === 'laeuft';
  return {
    titel: h.titel,
    text: h.text ?? '',
    symbol: h.symbol ?? '',
    art: h.art,
    gruppen: h.gruppen.map((g) => g.id),
    start: laeuft ? 'laeuft' : h.status === 'geplant' ? 'zeit' : 'sofort',
    ab_datum: h.status === 'geplant' ? ab.datum : ortsDatum(jetzt).datum,
    ab_zeit: h.status === 'geplant' ? ab.uhrzeit : '',
    ende: h.status === 'abgelaufen' ? 'heute' : 'datum',
    bis_datum: h.status === 'abgelaufen' ? '' : letzter.datum,
  };
}

/** Empty form; a template fills title, text and symbol. */
export function neueWerte(
  vorlage: { titel: string; text: string | null; symbol: string | null } | null,
  gruppen: string[],
  jetzt = new Date(),
): HinweisWerte {
  return {
    titel: vorlage?.titel ?? '',
    text: vorlage?.text ?? '',
    symbol: vorlage?.symbol ?? '',
    art: 'band',
    gruppen,
    start: 'sofort',
    ab_datum: ortsDatum(jetzt).datum,
    ab_zeit: '',
    ende: 'heute',
    bis_datum: '',
  };
}

async function protokoll(
  c: PoolClient,
  bereichId: string,
  aktion: 'hinweis_angelegt' | 'hinweis_geaendert' | 'hinweis_beendet' | 'hinweis_geloescht',
  titel: string,
  details: Record<string, unknown>,
  von: Handelnd,
  ip: string | null,
) {
  await writeAudit(c, {
    benutzer: von,
    bereichId,
    modul: 'inhalte',
    aktion,
    objekt: titel,
    ergebnis: 'ok',
    details,
    ip,
  });
}

/** Area of the chosen groups (one area per note); unknown or mixed groups are refused. */
async function bereichDerGruppen(c: PoolClient, gruppen: string[]): Promise<string> {
  const r = await c.query<{ bereich_id: string }>(
    'SELECT DISTINCT bereich_id FROM gruppen WHERE id = ANY ($1::uuid[])',
    [gruppen],
  );
  const n = await c.query<{ n: number }>(
    'SELECT count(*)::int AS n FROM gruppen WHERE id = ANY ($1::uuid[])',
    [gruppen],
  );
  if (n.rows[0]!.n !== gruppen.length) {
    throw new InhaltFehler('Einen der gewählten Orte gibt es nicht mehr. Lade die Seite neu.');
  }
  if (r.rows.length !== 1) {
    throw new InhaltFehler(
      'Wähle Orte aus einem Bereich. Für einen anderen Bereich lege einen zweiten Hinweis an.',
    );
  }
  return r.rows[0]!.bereich_id;
}

/** At most HINWEISE_JE_GRUPPE notes at the same time per group (from now on). */
async function grenzePruefen(c: PoolClient, h: HinweisDaten, ohne: string | null): Promise<void> {
  const ab = new Date(Math.max(h.ab.getTime(), Date.now()));
  const r = await c.query<{ name: string; n: number }>(
    `SELECT g.name, count(*)::int AS n
       FROM hinweis_gruppen hg JOIN hinweise x ON x.id = hg.hinweis_id
       JOIN gruppen g ON g.id = hg.gruppe_id
      WHERE hg.gruppe_id = ANY ($1::uuid[]) AND x.ab < $3 AND x.bis > $2
        AND ($4::uuid IS NULL OR x.id <> $4)
      GROUP BY g.name HAVING count(*) >= $5 ORDER BY g.name`,
    [h.gruppen, ab, h.bis, ohne, HINWEISE_JE_GRUPPE],
  );
  const voll = r.rows[0];
  if (voll) {
    throw new InhaltFehler(
      `In „${voll.name}“ laufen in dieser Zeit schon ${HINWEISE_JE_GRUPPE} Hinweise. Beende einen davon oder wähle eine andere Zeit.`,
    );
  }
}

async function gruppenSetzen(c: PoolClient, id: string, bereichId: string, gruppen: string[]) {
  await c.query('DELETE FROM hinweis_gruppen WHERE hinweis_id = $1', [id]);
  await c.query(
    `INSERT INTO hinweis_gruppen (hinweis_id, gruppe_id, bereich_id)
     SELECT $1, g, $2 FROM unnest($3::uuid[]) AS g`,
    [id, bereichId, gruppen],
  );
}

const fuerProtokoll = (h: HinweisDaten) => ({
  titel: h.titel,
  text: h.text,
  symbol: h.symbol,
  art: h.art,
  ab: h.ab.toISOString(),
  bis: h.bis.toISOString(),
  gruppen: h.gruppen.length,
});

export async function hinweisAnlegen(
  c: PoolClient,
  h: HinweisDaten,
  von: Handelnd,
  ip: string | null,
): Promise<string> {
  const bereichId = await bereichDerGruppen(c, h.gruppen);
  await funktionPruefen(c, bereichId, 'hinweise');
  await grenzePruefen(c, h, null);
  const r = await c.query<{ id: string }>(
    `INSERT INTO hinweise (bereich_id, titel, text, symbol, art, ab, bis)
     VALUES ($1, $2, $3, $4, $5, $6, $7) RETURNING id`,
    [bereichId, h.titel, h.text, h.symbol, h.art, h.ab, h.bis],
  );
  const id = r.rows[0]!.id;
  await gruppenSetzen(c, id, bereichId, h.gruppen);
  await protokoll(c, bereichId, 'hinweis_angelegt', h.titel, fuerProtokoll(h), von, ip);
  return id;
}

export async function hinweisAendern(
  c: PoolClient,
  id: string,
  h: HinweisDaten,
  von: Handelnd,
  ip: string | null,
): Promise<void> {
  const alt = await hinweisLaden(c, id);
  if (!alt) throw new InhaltFehler('Diesen Hinweis gibt es nicht mehr.');
  if (alt.status === 'abgelaufen') {
    throw new InhaltFehler('Der Hinweis ist abgelaufen. Zeige ihn erneut als neuen Hinweis.');
  }
  const bereichId = await bereichDerGruppen(c, h.gruppen);
  if (bereichId !== alt.bereich_id) {
    throw new InhaltFehler('Wähle Orte aus dem Bereich des Hinweises.');
  }
  await grenzePruefen(c, h, id);
  await c.query(
    `UPDATE hinweise SET titel = $2, text = $3, symbol = $4, art = $5, ab = $6, bis = $7
      WHERE id = $1`,
    [id, h.titel, h.text, h.symbol, h.art, h.ab, h.bis],
  );
  await gruppenSetzen(c, id, bereichId, h.gruppen);
  const vorher = fuerProtokoll({ ...alt, gruppen: alt.gruppen.map((g) => g.id) });
  await protokoll(
    c,
    bereichId,
    'hinweis_geaendert',
    h.titel,
    { vorher, nachher: fuerProtokoll(h) },
    von,
    ip,
  );
}

/** Ends a running note now (it stays in the list as ended). */
export async function hinweisBeenden(
  c: PoolClient,
  id: string,
  von: Handelnd,
  ip: string | null,
  jetzt = new Date(),
): Promise<string> {
  const alt = await hinweisLaden(c, id, jetzt);
  if (!alt) throw new InhaltFehler('Diesen Hinweis gibt es nicht mehr.');
  if (alt.status !== 'laeuft') throw new InhaltFehler('Dieser Hinweis läuft gerade nicht.');
  // The end is now, never later: the page loads the list right after this action, and an
  // end even a second ahead would still list the note as running. For a note that started
  // this very moment the start moves back a second instead (keeps „bis > ab“).
  const ab = new Date(Math.min(alt.ab.getTime(), jetzt.getTime() - 1000));
  await c.query('UPDATE hinweise SET ab = $2, bis = $3 WHERE id = $1', [id, ab, jetzt]);
  await protokoll(c, alt.bereich_id, 'hinweis_beendet', alt.titel, {}, von, ip);
  return alt.titel;
}

/** Deletes a planned or ended note. */
export async function hinweisLoeschen(
  c: PoolClient,
  id: string,
  von: Handelnd,
  ip: string | null,
): Promise<string> {
  const alt = await hinweisLaden(c, id);
  if (!alt) throw new InhaltFehler('Diesen Hinweis gibt es nicht mehr.');
  if (alt.status === 'laeuft') throw new InhaltFehler('Beende den Hinweis, bevor du ihn löschst.');
  await c.query('DELETE FROM hinweise WHERE id = $1', [id]);
  await protokoll(c, alt.bereich_id, 'hinweis_geloescht', alt.titel, {}, von, ip);
  return alt.titel;
}

/** Worker: removes notes ended more than AUFBEWAHRUNG_TAGE days ago. */
export async function hinweiseAufraeumen(
  c: Pick<PoolClient, 'query'>,
  tage = AUFBEWAHRUNG_TAGE,
): Promise<number> {
  const r = await c.query('DELETE FROM hinweise WHERE bis < now() - make_interval(days => $1)', [
    tage,
  ]);
  return r.rowCount ?? 0;
}

// Templates (title, text, symbol): kept by the editors, used by everyone writing notes.

export interface HinweisVorlage {
  id: string;
  bereich_id: string;
  bereich: string;
  titel: string;
  text: string | null;
  symbol: Symbol | null;
}

export async function vorlagenLaden(c: PoolClient): Promise<HinweisVorlage[]> {
  const r = await c.query<HinweisVorlage>(
    `SELECT v.id, v.bereich_id, b.name AS bereich, v.titel, v.text, v.symbol
       FROM hinweis_vorlagen v JOIN bereiche b ON b.id = v.bereich_id
      WHERE 'hinweise' = ANY (b.funktionen)
      ORDER BY b.name, v.titel`,
  );
  return r.rows;
}

export async function vorlageLaden(c: PoolClient, id: string): Promise<HinweisVorlage | null> {
  return (await vorlagenLaden(c)).find((v) => v.id === id) ?? null;
}

export type VorlageWerte = { titel: string; text: string; symbol: string; bereich: string };

export function vorlagePruefen(form: FormData):
  | {
      ok: true;
      vorlage: { titel: string; text: string | null; symbol: Symbol | null; bereich: string };
    }
  | { ok: false; feld: keyof VorlageWerte; fehler: string; werte: VorlageWerte } {
  const werte: VorlageWerte = {
    titel: String(form.get('titel') ?? '')
      .trim()
      .replace(/\s+/g, ' '),
    text: String(form.get('text') ?? '').trim(),
    symbol: String(form.get('symbol') ?? ''),
    bereich: String(form.get('bereich') ?? ''),
  };
  const fehler = (feld: keyof VorlageWerte, text: string) =>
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
  if (!z.uuid().safeParse(werte.bereich).success) return fehler('bereich', 'Wähle einen Bereich.');
  return {
    ok: true,
    vorlage: {
      titel: werte.titel,
      text: werte.text || null,
      symbol: (werte.symbol || null) as Symbol | null,
      bereich: werte.bereich,
    },
  };
}

const doppelt = (err: unknown) =>
  typeof err === 'object' && err !== null && 'code' in err && err.code === '23505';

/** Creates (id null) or changes a template. */
export async function vorlageSpeichern(
  c: PoolClient,
  id: string | null,
  v: { titel: string; text: string | null; symbol: Symbol | null; bereich: string },
  von: Handelnd,
  ip: string | null,
): Promise<string> {
  await funktionPruefen(c, v.bereich, 'hinweise');
  let neu = id;
  try {
    if (id) {
      const r = await c.query(
        'UPDATE hinweis_vorlagen SET titel = $2, text = $3, symbol = $4 WHERE id = $1 AND bereich_id = $5',
        [id, v.titel, v.text, v.symbol, v.bereich],
      );
      if (!r.rowCount) throw new InhaltFehler('Diese Textvorlage gibt es nicht mehr.');
    } else {
      const n = await c.query<{ n: number }>(
        'SELECT count(*)::int AS n FROM hinweis_vorlagen WHERE bereich_id = $1',
        [v.bereich],
      );
      if (n.rows[0]!.n >= VORLAGEN_MAX) {
        throw new InhaltFehler(
          `Ein Bereich hat höchstens ${VORLAGEN_MAX} Textvorlagen. Lösche eine, die ihr nicht mehr braucht.`,
        );
      }
      const r = await c.query<{ id: string }>(
        `INSERT INTO hinweis_vorlagen (bereich_id, titel, text, symbol) VALUES ($1, $2, $3, $4)
         RETURNING id`,
        [v.bereich, v.titel, v.text, v.symbol],
      );
      neu = r.rows[0]!.id;
    }
  } catch (err) {
    if (doppelt(err)) throw new InhaltFehler('Eine Textvorlage mit diesem Titel gibt es schon.');
    throw err;
  }
  await writeAudit(c, {
    benutzer: von,
    bereichId: v.bereich,
    modul: 'inhalte',
    aktion: id ? 'hinweis_vorlage_geaendert' : 'hinweis_vorlage_angelegt',
    objekt: v.titel,
    ergebnis: 'ok',
    details: { text: v.text, symbol: v.symbol },
    ip,
  });
  return neu!;
}

export async function vorlageLoeschen(
  c: PoolClient,
  id: string,
  von: Handelnd,
  ip: string | null,
): Promise<string> {
  const r = await c.query<{ titel: string; bereich_id: string }>(
    'DELETE FROM hinweis_vorlagen WHERE id = $1 RETURNING titel, bereich_id',
    [id],
  );
  const v = r.rows[0];
  if (!v) throw new InhaltFehler('Diese Textvorlage gibt es nicht mehr.');
  await writeAudit(c, {
    benutzer: von,
    bereichId: v.bereich_id,
    modul: 'inhalte',
    aktion: 'hinweis_vorlage_geloescht',
    objekt: v.titel,
    ergebnis: 'ok',
    details: {},
    ip,
  });
  return v.titel;
}

/** „Hinweise erlaubt“ of a group: whether the staff may show notes there. */
export async function gruppeHinweiseSetzen(
  c: PoolClient,
  gruppeId: string,
  an: boolean,
  von: Handelnd,
  ip: string | null,
): Promise<void> {
  const r = await c.query<{ name: string; bereich_id: string; vorher: boolean }>(
    `UPDATE gruppen g SET hinweise = $2 FROM (SELECT hinweise FROM gruppen WHERE id = $1) alt
      WHERE g.id = $1 RETURNING g.name, g.bereich_id, alt.hinweise AS vorher`,
    [gruppeId, an],
  );
  const g = r.rows[0];
  if (!g) throw new InhaltFehler('Diese Gruppe gibt es nicht mehr.');
  if (g.vorher === an) return;
  await writeAudit(c, {
    benutzer: von,
    bereichId: g.bereich_id,
    modul: 'inhalte',
    aktion: 'gruppe_hinweise',
    objekt: g.name,
    ergebnis: 'ok',
    details: { vorher: g.vorher, nachher: an },
    ip,
  });
}
