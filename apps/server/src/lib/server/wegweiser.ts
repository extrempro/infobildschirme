// Wayfinding („Wegweiser“, from 0.57.0, decision 12/2026): levels with symbols left, centre
// and right, shown all the time on selected screens. Symbols are switched by hand (until
// switched back), by rules (times of day or around performances) and per screen. Runs inside
// the content context (RLS per area); assigning a screen needs the right „Verwaltung“.
import { SEITEN, SYMBOLE, type Seite, type Symbol } from '@infobildschirme/manifest';
import type { PoolClient } from 'pg';
import { z } from 'zod';
import { writeAudit } from './audit.ts';
import type { Handelnd } from './auth/einladungen.ts';
import { funktionPruefen, InhaltFehler, namePruefen } from './inhalte.ts';

export { SEITEN, SYMBOLE, type Seite, type Symbol };

export const SYMBOL_TEXT: Record<Symbol, string> = {
  garderobe: 'Garderobe',
  gastronomie: 'Gastronomie',
  bar: 'Bar',
  information: 'Information',
  wc: 'WC',
  aufzug: 'Aufzug',
};
export const SEITE_TEXT: Record<Seite, string> = {
  links: 'Links',
  mitte: 'Mitte',
  rechts: 'Rechts',
};
export const TAG_TEXT = ['Mo', 'Di', 'Mi', 'Do', 'Fr', 'Sa', 'So'] as const;
export const MAX_EBENEN = 12;
export const ABSCHALT_MODI = ['gruppe', 'eigen', 'keine'] as const;
export type AbschaltModus = (typeof ABSCHALT_MODI)[number];

export function wegweiserKuerzel(nummer: number): string {
  return `W-${String(nummer).padStart(2, '0')}`;
}

export interface RegelZeile {
  id: string;
  art: 'zeit' | 'vorstellung';
  tage: number[] | null;
  von: string | null;
  bis: string | null;
  spielstaette: string | null;
  vorlauf_min: number | null;
  nachlauf_min: number | null;
}

export interface SymbolZeile {
  id: string;
  seite: Seite;
  art: Symbol;
  /** true on, false off by hand; null = by rules (without rules: on). */
  hand: boolean | null;
  geschaltet_am: Date | null;
  regeln: RegelZeile[];
}

export interface EbeneZeile {
  id: string;
  position: number;
  titel: string;
  titel_en: string | null;
  symbole: SymbolZeile[];
}

export interface WegweiserZeile {
  id: string;
  nummer: number;
  bereich_id: string;
  bereich: string;
  name: string;
  kopf_links: string | null;
  kopf_rechts: string | null;
  /** Shutdown time (from 0.58.0): like the group, an own time or none (always on). */
  abschalt_modus: AbschaltModus;
  abschalt_von: string | null;
  abschalt_bis: string | null;
  abschalt_wochenende: boolean;
  abschalt_verlaengern: boolean;
  /** Venues whose performances switch on (from 0.73.0). */
  abschalt_spielstaetten: string[];
  ebenen: EbeneZeile[];
  /** Screens that show this wayfinding view. */
  bildschirme: { id: string; name: string; nummer: number }[];
  /** Differences per screen: screen → symbol → on/off. */
  abweichungen: { bildschirm_id: string; symbol_id: string; an: boolean }[];
}

/** Text of a rule, e.g. „Mo–Sa 18:00–23:00“ or „bei Vorstellungen (Saal A), 90 Min. vorher“. */
export function regelText(
  r: Pick<
    RegelZeile,
    'art' | 'tage' | 'von' | 'bis' | 'spielstaette' | 'vorlauf_min' | 'nachlauf_min'
  >,
): string {
  if (r.art === 'zeit') {
    const t = [...(r.tage ?? [])].sort((a, b) => a - b);
    const zusammen =
      t.length === 7
        ? 'täglich'
        : t.length > 2 && t.every((x, i) => i === 0 || x === t[i - 1]! + 1)
          ? `${TAG_TEXT[t[0]! - 1]}–${TAG_TEXT[t.at(-1)! - 1]}`
          : t.map((x) => TAG_TEXT[x - 1]).join(', ');
    return `${zusammen} ${r.von}–${r.bis}`;
  }
  const wo = r.spielstaette ? ` (${r.spielstaette})` : '';
  const nach = r.nachlauf_min ? `, ${r.nachlauf_min} Min. danach` : '';
  return `bei Vorstellungen${wo}, ${r.vorlauf_min ?? 0} Min. vorher bis Ende${nach}`;
}

/** State of a symbol for the whole wayfinding view (without differences per screen). */
export function symbolZustand(s: Pick<SymbolZeile, 'hand' | 'regeln'>): 'an' | 'aus' | 'plan' {
  if (s.hand === true) return 'an';
  if (s.hand === false) return 'aus';
  return s.regeln.length > 0 ? 'plan' : 'an';
}

// ---------------------------------------------------------------- reading

const SELECT = `
  SELECT w.id, w.nummer, w.bereich_id, b.name AS bereich, w.name, w.kopf_links, w.kopf_rechts,
         w.abschalt_modus, to_char(w.abschalt_von, 'HH24:MI') AS abschalt_von,
         to_char(w.abschalt_bis, 'HH24:MI') AS abschalt_bis, w.abschalt_wochenende,
         w.abschalt_verlaengern, w.abschalt_spielstaetten
    FROM wegweiser w JOIN bereiche b ON b.id = w.bereich_id`;

async function ergaenzen(
  c: PoolClient,
  zeilen: Omit<WegweiserZeile, 'ebenen' | 'bildschirme' | 'abweichungen'>[],
): Promise<WegweiserZeile[]> {
  const ids = zeilen.map((z) => z.id);
  const e = await c.query<EbeneZeile & { wegweiser_id: string }>(
    `SELECT id, wegweiser_id, position, titel, titel_en FROM wegweiser_ebenen
      WHERE wegweiser_id = ANY ($1::uuid[]) ORDER BY wegweiser_id, position`,
    [ids],
  );
  const s = await c.query<SymbolZeile & { ebene_id: string }>(
    `SELECT s.id, s.ebene_id, s.seite, s.art, s.hand, s.geschaltet_am
       FROM wegweiser_symbole s JOIN wegweiser_ebenen e ON e.id = s.ebene_id
      WHERE e.wegweiser_id = ANY ($1::uuid[])
      ORDER BY s.ebene_id, array_position($2::text[], s.seite), array_position($3::text[], s.art)`,
    [ids, SEITEN, SYMBOLE],
  );
  const r = await c.query<RegelZeile & { symbol_id: string }>(
    `SELECT r.id, r.symbol_id, r.art, r.tage::int[] AS tage, r.von, r.bis, r.spielstaette,
            r.vorlauf_min, r.nachlauf_min
       FROM wegweiser_regeln r JOIN wegweiser_symbole s ON s.id = r.symbol_id
       JOIN wegweiser_ebenen e ON e.id = s.ebene_id
      WHERE e.wegweiser_id = ANY ($1::uuid[]) ORDER BY r.symbol_id, r.art, r.von NULLS LAST, r.id`,
    [ids],
  );
  const bs = await c.query<{ id: string; name: string; nummer: number; wegweiser_id: string }>(
    `SELECT id, name, nummer, wegweiser_id FROM bildschirme
      WHERE wegweiser_id = ANY ($1::uuid[]) AND ausgemustert_am IS NULL ORDER BY nummer`,
    [ids],
  );
  const ab = await c.query<{
    bildschirm_id: string;
    symbol_id: string;
    an: boolean;
    wegweiser_id: string;
  }>(
    `SELECT a.bildschirm_id, a.symbol_id, a.an, e.wegweiser_id
       FROM wegweiser_abweichungen a JOIN wegweiser_symbole s ON s.id = a.symbol_id
       JOIN wegweiser_ebenen e ON e.id = s.ebene_id
      WHERE e.wegweiser_id = ANY ($1::uuid[])`,
    [ids],
  );
  return zeilen.map((w) => ({
    ...w,
    ebenen: e.rows
      .filter((x) => x.wegweiser_id === w.id)
      .map(({ wegweiser_id: _w, ...x }) => ({
        ...x,
        symbole: s.rows
          .filter((y) => y.ebene_id === x.id)
          .map(({ ebene_id: _e, ...y }) => ({
            ...y,
            regeln: r.rows.filter((q) => q.symbol_id === y.id).map(({ symbol_id: _s, ...q }) => q),
          })),
      })),
    bildschirme: bs.rows
      .filter((b) => b.wegweiser_id === w.id)
      .map(({ wegweiser_id: _w, ...b }) => b),
    abweichungen: ab.rows
      .filter((a) => a.wegweiser_id === w.id)
      .map(({ wegweiser_id: _w, ...a }) => a),
  }));
}

export async function listWegweiser(c: PoolClient): Promise<WegweiserZeile[]> {
  const r = await c.query(`${SELECT} ORDER BY b.name, w.name`);
  return ergaenzen(c, r.rows);
}

export async function getWegweiser(c: PoolClient, id: string): Promise<WegweiserZeile | null> {
  const r = await c.query(`${SELECT} WHERE w.id = $1`, [id]);
  if (!r.rows[0]) return null;
  return (await ergaenzen(c, r.rows))[0] ?? null;
}

async function zeile(
  c: PoolClient,
  id: string,
): Promise<{ bereich_id: string; nummer: number; name: string }> {
  const r = await c.query<{ bereich_id: string; nummer: number; name: string }>(
    'SELECT bereich_id, nummer, name FROM wegweiser WHERE id = $1',
    [id],
  );
  if (!r.rows[0]) throw new InhaltFehler('Diesen Wegweiser gibt es nicht mehr.');
  return r.rows[0];
}

async function protokoll(
  c: PoolClient,
  w: { bereich_id: string; nummer: number },
  aktion: string,
  von: Handelnd,
  ip: string | null,
  details?: Record<string, unknown>,
) {
  await writeAudit(c, {
    benutzer: von,
    bereichId: w.bereich_id,
    modul: 'inhalte',
    aktion,
    objekt: wegweiserKuerzel(w.nummer),
    ergebnis: 'ok',
    details,
    ip,
  });
}

// ---------------------------------------------------------------- structure

const optText = (max: number, name: string) =>
  z
    .string()
    .trim()
    .max(max, `${name}: höchstens ${max} Zeichen.`)
    .nullable()
    .transform((v) => (v === '' || v === null ? null : v));

export const ebeneSchema = z.object({
  id: z.uuid().nullable(),
  titel: z
    .string()
    .trim()
    .min(1, 'Gib jeder Ebene einen Titel.')
    .max(60, 'Titel: höchstens 60 Zeichen.'),
  titel_en: optText(60, 'Titel auf Englisch'),
  symbole: z.object({
    links: z.array(z.enum(SYMBOLE)),
    mitte: z.array(z.enum(SYMBOLE)),
    rechts: z.array(z.enum(SYMBOLE)),
  }),
});
export const aufbauSchema = z.object({
  name: z.string(),
  kopf_links: optText(80, 'Kopfzeile links'),
  kopf_rechts: optText(80, 'Kopfzeile rechts'),
  ebenen: z
    .array(ebeneSchema)
    .min(1, 'Lege mindestens eine Ebene an.')
    .max(MAX_EBENEN, `Höchstens ${MAX_EBENEN} Ebenen.`),
});
export type Aufbau = z.infer<typeof aufbauSchema>;

/** Reads the form of the editor: fields `e{i}_id`, `e{i}_titel`, `e{i}_titel_en`, `e{i}_{seite}` (several). */
export function aufbauAusFormular(form: FormData): unknown {
  const anzahl = Math.min(Number(form.get('ebenen') ?? 0) || 0, MAX_EBENEN + 1);
  const ebenen = [];
  for (let i = 0; i < anzahl; i++) {
    const id = String(form.get(`e${i}_id`) ?? '');
    ebenen.push({
      id: id === '' ? null : id,
      titel: String(form.get(`e${i}_titel`) ?? ''),
      titel_en: String(form.get(`e${i}_titel_en`) ?? ''),
      symbole: Object.fromEntries(SEITEN.map((s) => [s, form.getAll(`e${i}_${s}`).map(String)])),
    });
  }
  return {
    name: String(form.get('name') ?? ''),
    kopf_links: String(form.get('kopf_links') ?? ''),
    kopf_rechts: String(form.get('kopf_rechts') ?? ''),
    ebenen,
  };
}

export async function createWegweiser(
  c: PoolClient,
  bereichId: string,
  nameRoh: string,
  von: Handelnd,
  ip: string | null,
): Promise<{ id: string }> {
  const name = namePruefen(nameRoh, 80);
  await funktionPruefen(c, bereichId, 'wegweiser');
  const r = await c.query<{ id: string; nummer: number }>(
    `INSERT INTO wegweiser (bereich_id, name, erstellt_von) VALUES ($1, $2, $3) RETURNING id, nummer`,
    [bereichId, name, von.id],
  );
  const w = r.rows[0]!;
  await c.query(
    `INSERT INTO wegweiser_ebenen (wegweiser_id, bereich_id, position, titel) VALUES ($1, $2, 0, 'Eingang')`,
    [w.id, bereichId],
  );
  await protokoll(c, { bereich_id: bereichId, nummer: w.nummer }, 'wegweiser_angelegt', von, ip, {
    name,
  });
  return { id: w.id };
}

/**
 * Saves name, head and levels. Levels and symbols keep their ids (switching, rules and
 * differences stay), new ones are added, missing ones removed with their rules.
 */
export async function updateAufbau(
  c: PoolClient,
  id: string,
  a: Aufbau,
  von: Handelnd,
  ip: string | null,
): Promise<void> {
  const w = await zeile(c, id);
  const name = namePruefen(a.name, 80);
  await c.query(
    `UPDATE wegweiser SET name = $2, kopf_links = $3, kopf_rechts = $4, geaendert_am = now() WHERE id = $1`,
    [id, name, a.kopf_links, a.kopf_rechts],
  );
  const behalten = a.ebenen.flatMap((e) => (e.id ? [e.id] : []));
  await c.query(
    'DELETE FROM wegweiser_ebenen WHERE wegweiser_id = $1 AND NOT (id = ANY ($2::uuid[]))',
    [id, behalten],
  );
  await c.query('SET CONSTRAINTS wegweiser_ebenen_position_key DEFERRED');
  for (const [i, e] of a.ebenen.entries()) {
    let ebeneId = e.id;
    if (ebeneId) {
      const u = await c.query(
        `UPDATE wegweiser_ebenen SET position = $3, titel = $4, titel_en = $5
          WHERE id = $1 AND wegweiser_id = $2`,
        [ebeneId, id, i, e.titel, e.titel_en],
      );
      if (u.rowCount === 0)
        throw new InhaltFehler('Eine Ebene gibt es nicht mehr. Lade die Seite neu.');
    } else {
      ebeneId = (
        await c.query<{ id: string }>(
          `INSERT INTO wegweiser_ebenen (wegweiser_id, bereich_id, position, titel, titel_en)
           VALUES ($1, $2, $3, $4, $5) RETURNING id`,
          [id, w.bereich_id, i, e.titel, e.titel_en],
        )
      ).rows[0]!.id;
    }
    const gewuenscht = SEITEN.flatMap((s) =>
      [...new Set(e.symbole[s])].map((art) => `${s}:${art}`),
    );
    await c.query(
      `DELETE FROM wegweiser_symbole WHERE ebene_id = $1 AND NOT ((seite || ':' || art) = ANY ($2::text[]))`,
      [ebeneId, gewuenscht],
    );
    for (const s of SEITEN) {
      for (const art of new Set(e.symbole[s])) {
        await c.query(
          `INSERT INTO wegweiser_symbole (ebene_id, bereich_id, seite, art) VALUES ($1, $2, $3, $4)
           ON CONFLICT (ebene_id, seite, art) DO NOTHING`,
          [ebeneId, w.bereich_id, s, art],
        );
      }
    }
  }
  await protokoll(c, w, 'wegweiser_geaendert', von, ip, { name, ebenen: a.ebenen.length });
}

export async function deleteWegweiser(
  c: PoolClient,
  id: string,
  von: Handelnd,
  ip: string | null,
): Promise<void> {
  const w = await zeile(c, id);
  const b = await c.query<{ name: string }>(
    'SELECT name FROM bildschirme WHERE wegweiser_id = $1 AND ausgemustert_am IS NULL ORDER BY nummer',
    [id],
  );
  if (b.rows.length > 0) {
    throw new InhaltFehler(
      `Der Wegweiser läuft noch auf ${b.rows.map((x) => `„${x.name}“`).join(', ')}. Stelle diese Bildschirme zuerst um.`,
    );
  }
  await c.query('UPDATE bildschirme SET wegweiser_id = NULL WHERE wegweiser_id = $1', [id]);
  await c.query('DELETE FROM wegweiser WHERE id = $1', [id]);
  await protokoll(c, w, 'wegweiser_geloescht', von, ip, { name: w.name });
}

// ---------------------------------------------------------------- switching

async function symbolVon(c: PoolClient, symbolId: string, wegweiserId: string) {
  const r = await c.query<{ art: Symbol; seite: Seite; titel: string }>(
    `SELECT s.art, s.seite, e.titel FROM wegweiser_symbole s JOIN wegweiser_ebenen e ON e.id = s.ebene_id
      WHERE s.id = $1 AND e.wegweiser_id = $2`,
    [symbolId, wegweiserId],
  );
  if (!r.rows[0]) throw new InhaltFehler('Dieses Symbol gibt es nicht mehr. Lade die Seite neu.');
  return r.rows[0];
}

/**
 * Switches a symbol: for all screens („an“/„aus“ by hand, „plan“ = follow the rules again),
 * or for one screen (a difference; „plan“ = like all others again).
 */
export async function schalten(
  c: PoolClient,
  wegweiserId: string,
  symbolId: string,
  wert: 'an' | 'aus' | 'plan',
  bildschirmId: string | null,
  von: Handelnd,
  ip: string | null,
): Promise<string> {
  const w = await zeile(c, wegweiserId);
  const s = await symbolVon(c, symbolId, wegweiserId);
  const was = `${SYMBOL_TEXT[s.art]} (${s.titel}, ${SEITE_TEXT[s.seite].toLowerCase()})`;
  if (bildschirmId) {
    const b = await c.query<{ name: string }>(
      'SELECT name FROM bildschirme WHERE id = $1 AND wegweiser_id = $2',
      [bildschirmId, wegweiserId],
    );
    if (!b.rows[0]) throw new InhaltFehler('Dieser Bildschirm zeigt den Wegweiser nicht.');
    if (wert === 'plan') {
      await c.query(
        'DELETE FROM wegweiser_abweichungen WHERE symbol_id = $1 AND bildschirm_id = $2',
        [symbolId, bildschirmId],
      );
    } else {
      await c.query(
        `INSERT INTO wegweiser_abweichungen (symbol_id, bildschirm_id, bereich_id, an) VALUES ($1, $2, $3, $4)
         ON CONFLICT (symbol_id, bildschirm_id) DO UPDATE SET an = EXCLUDED.an`,
        [symbolId, bildschirmId, w.bereich_id, wert === 'an'],
      );
    }
    await protokoll(c, w, 'wegweiser_geschaltet', von, ip, {
      symbol: was,
      wert,
      bildschirm: b.rows[0].name,
    });
    return `${was} auf „${b.rows[0].name}“: ${wert === 'plan' ? 'wie alle' : wert}`;
  }
  await c.query('UPDATE wegweiser_symbole SET hand = $2, geschaltet_am = now() WHERE id = $1', [
    symbolId,
    wert === 'plan' ? null : wert === 'an',
  ]);
  await protokoll(c, w, 'wegweiser_geschaltet', von, ip, { symbol: was, wert });
  return `${was}: ${wert === 'plan' ? 'folgt dem Zeitplan' : wert}`;
}

/** Removes all differences of one screen: it shows the wayfinding view like all others. */
export async function angleichen(
  c: PoolClient,
  wegweiserId: string,
  bildschirmId: string,
  von: Handelnd,
  ip: string | null,
): Promise<void> {
  const w = await zeile(c, wegweiserId);
  await c.query(
    `DELETE FROM wegweiser_abweichungen a USING wegweiser_symbole s, wegweiser_ebenen e
      WHERE a.symbol_id = s.id AND s.ebene_id = e.id AND e.wegweiser_id = $1 AND a.bildschirm_id = $2`,
    [wegweiserId, bildschirmId],
  );
  await protokoll(c, w, 'wegweiser_angeglichen', von, ip);
}

// ---------------------------------------------------------------- rules

const uhrzeit = z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/, 'Gib die Zeit als HH:MM an.');
export const regelSchema = z.discriminatedUnion('art', [
  z.object({
    art: z.literal('zeit'),
    tage: z.array(z.coerce.number().int().min(1).max(7)).min(1, 'Wähle mindestens einen Tag.'),
    von: uhrzeit,
    bis: z.union([uhrzeit, z.literal('24:00')], 'Gib die Zeit als HH:MM an.'),
  }),
  z.object({
    art: z.literal('vorstellung'),
    spielstaette: z
      .string()
      .trim()
      .max(200)
      .transform((v) => (v === '' ? null : v)),
    vorlauf_min: z.coerce.number().int('Ganze Minuten.').min(0).max(600, 'Höchstens 600 Minuten.'),
    nachlauf_min: z.coerce.number().int('Ganze Minuten.').min(0).max(600, 'Höchstens 600 Minuten.'),
  }),
]);
export type RegelEingabe = z.infer<typeof regelSchema>;

export async function addRegel(
  c: PoolClient,
  wegweiserId: string,
  symbolId: string,
  r: RegelEingabe,
  von: Handelnd,
  ip: string | null,
): Promise<void> {
  const w = await zeile(c, wegweiserId);
  const s = await symbolVon(c, symbolId, wegweiserId);
  if (r.art === 'zeit' && r.bis !== '24:00' && r.bis <= r.von) {
    throw new InhaltFehler('Das Ende muss nach dem Anfang liegen.');
  }
  await c.query(
    `INSERT INTO wegweiser_regeln (symbol_id, bereich_id, art, tage, von, bis, spielstaette, vorlauf_min, nachlauf_min)
     VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9)`,
    r.art === 'zeit'
      ? [
          symbolId,
          w.bereich_id,
          'zeit',
          [...new Set(r.tage)].sort(),
          r.von,
          r.bis,
          null,
          null,
          null,
        ]
      : [
          symbolId,
          w.bereich_id,
          'vorstellung',
          null,
          null,
          null,
          r.spielstaette,
          r.vorlauf_min,
          r.nachlauf_min,
        ],
  );
  // a rule only works when the symbol is not switched by hand
  await c.query('UPDATE wegweiser_symbole SET hand = NULL WHERE id = $1', [symbolId]);
  await protokoll(c, w, 'wegweiser_regel_angelegt', von, ip, {
    symbol: `${SYMBOL_TEXT[s.art]} (${s.titel})`,
  });
}

export async function deleteRegel(
  c: PoolClient,
  wegweiserId: string,
  regelId: string,
  von: Handelnd,
  ip: string | null,
): Promise<void> {
  const w = await zeile(c, wegweiserId);
  const r = await c.query(
    `DELETE FROM wegweiser_regeln r USING wegweiser_symbole s, wegweiser_ebenen e
      WHERE r.id = $1 AND r.symbol_id = s.id AND s.ebene_id = e.id AND e.wegweiser_id = $2`,
    [regelId, wegweiserId],
  );
  if (r.rowCount === 0) throw new InhaltFehler('Diesen Zeitplan gibt es nicht mehr.');
  await protokoll(c, w, 'wegweiser_regel_geloescht', von, ip);
}

// ---------------------------------------------------------------- screens

/** Shows the wayfinding view permanently on a screen (or no longer: null). */
export async function setBildschirmWegweiser(
  c: PoolClient,
  bildschirmId: string,
  wegweiserId: string | null,
  von: Handelnd,
  ip: string | null,
): Promise<string | null> {
  const b = await c.query<{ bereich_id: string; nummer: number }>(
    'SELECT bereich_id, nummer FROM bildschirme WHERE id = $1',
    [bildschirmId],
  );
  if (!b.rows[0]) throw new InhaltFehler('Diesen Bildschirm gibt es nicht mehr.');
  let name: string | null = null;
  if (wegweiserId) {
    const w = await zeile(c, wegweiserId);
    if (w.bereich_id !== b.rows[0].bereich_id) {
      throw new InhaltFehler('Der Wegweiser gehört zu einem anderen Bereich als der Bildschirm.');
    }
    name = w.name;
  }
  // changing a screen needs the right „Verwaltung“ (RLS); without it nothing is updated
  const u = await c.query('UPDATE bildschirme SET wegweiser_id = $2 WHERE id = $1', [
    bildschirmId,
    wegweiserId,
  ]);
  if (u.rowCount === 0) throw new InhaltFehler('Du darfst diesen Bildschirm nicht ändern.');
  await writeAudit(c, {
    benutzer: von,
    bereichId: b.rows[0].bereich_id,
    modul: 'bildschirme',
    aktion: 'wegweiser_gesetzt',
    objekt: `S-${String(b.rows[0].nummer).padStart(2, '0')}`,
    ergebnis: 'ok',
    details: { wegweiser: name },
    ip,
  });
  return name;
}

// ---------------------------------------------------------------- shutdown time

export type WegweiserAbschaltung =
  | { modus: 'gruppe' | 'keine' }
  | {
      modus: 'eigen';
      aus_ab: string;
      an_um: string;
      wochenende: boolean;
      verlaengern: boolean;
      /** Venues for „Bei Vorstellungen an“, at least one (from 0.73.0). */
      spielstaetten?: string[];
    };

/** Text of the shutdown time, e.g. „aus 23:00–07:00, am Wochenende aus“. */
export function abschaltText(a: {
  aus_ab: string;
  an_um: string;
  wochenende: boolean;
  verlaengern: boolean;
  spielstaetten?: readonly string[];
}): string {
  const orte = a.spielstaetten?.length ? ` (${a.spielstaetten.join(', ')})` : '';
  return [
    `aus ${a.aus_ab}–${a.an_um}`,
    ...(a.wochenende ? ['am Wochenende aus'] : []),
    ...(a.verlaengern ? [`bei Vorstellungen an${orte}`] : []),
  ].join(', ');
}

/** Sets the shutdown time of all screens that show the wayfinding view. */
export async function setWegweiserAbschaltung(
  c: PoolClient,
  wegweiserId: string,
  a: WegweiserAbschaltung,
  von: Handelnd,
  ip: string | null,
): Promise<void> {
  const w = await zeile(c, wegweiserId);
  if (a.modus === 'eigen' && a.aus_ab === a.an_um) {
    throw new InhaltFehler('„Aus ab“ und „An um“ müssen sich unterscheiden.');
  }
  const eigen = a.modus === 'eigen' ? a : null;
  const orte = eigen?.verlaengern
    ? [...new Set((eigen.spielstaetten ?? []).map((o) => o.trim()).filter((o) => o !== ''))]
    : [];
  if (eigen?.verlaengern && orte.length === 0) {
    throw new InhaltFehler('Wähle für „Bei Vorstellungen an“ mindestens eine Spielstätte.');
  }
  if (orte.length > 50 || orte.some((o) => o.length > 200)) {
    throw new InhaltFehler('Zu viele oder zu lange Spielstätten.');
  }
  await c.query(
    `UPDATE wegweiser SET abschalt_modus = $2, abschalt_von = $3, abschalt_bis = $4,
            abschalt_wochenende = $5, abschalt_verlaengern = $6, abschalt_spielstaetten = $7,
            geaendert_am = now()
      WHERE id = $1`,
    [
      wegweiserId,
      a.modus,
      eigen?.aus_ab ?? null,
      eigen?.an_um ?? null,
      eigen?.wochenende ?? false,
      eigen?.verlaengern ?? false,
      orte,
    ],
  );
  await protokoll(c, w, 'wegweiser_abschaltzeit', von, ip, {
    modus: a.modus,
    ...(eigen ? { zeit: abschaltText({ ...eigen, spielstaetten: orte }) } : {}),
  });
}
