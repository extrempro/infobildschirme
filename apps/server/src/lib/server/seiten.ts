// Pages („Seiten“, from 0.54.0, decision 12/2026): a slide with a fixed grid of zones – a
// medium, text or a live block from the performance schedule. Kept as a collection per area
// and put into playlists like a medium. Runs inside the content context (RLS per area).
import {
  AUSRICHTUNGEN,
  RASTER,
  RASTER_ZONEN,
  SENKRECHT,
  VERTEILUNGEN,
  zonenAusrichtung,
  zonenLage,
  type Raster,
  type ZonenLage,
} from '@infobildschirme/manifest';
import type { PoolClient } from 'pg';
import { z } from 'zod';
import { writeAudit } from './audit.ts';
import type { Handelnd } from './auth/einladungen.ts';
import { funktionPruefen, InhaltFehler, namePruefen, playlistKuerzel } from './inhalte.ts';

export { RASTER, RASTER_ZONEN, type Raster };

/** Places of the zones per grid and orientation in percent (marks on the editor preview). */
export function rasterLagen(): Record<Raster, Record<'quer' | 'hoch', ZonenLage[]>> {
  const prozent = (l: ZonenLage): ZonenLage => ({
    links: l.links * 100,
    oben: l.oben * 100,
    breite: l.breite * 100,
    hoehe: l.hoehe * 100,
  });
  return Object.fromEntries(
    RASTER.map((r) => [
      r,
      { quer: zonenLage(r, 'quer').map(prozent), hoch: zonenLage(r, 'hoch').map(prozent) },
    ]),
  ) as Record<Raster, Record<'quer' | 'hoch', ZonenLage[]>>;
}

export const SEITE_DAUER_MS = 12_000;
export const SEITE_DAUER_MIN_S = 3;
export const SEITE_DAUER_MAX_S = 600;

export function seitenKuerzel(nummer: number): string {
  return `SE-${String(nummer).padStart(2, '0')}`;
}

export const RASTER_TEXT: Record<Raster, string> = {
  vollbild: 'Vollbild',
  fuss: 'Haupt + Fuß',
  seite: 'Haupt + Seite',
  halb: 'Halb / halb',
  seite_fuss: 'Haupt + Seite + Fuß',
};

export const ZONEN_TEXT: Record<string, string> = {
  haupt: 'Hauptzone',
  seite: 'Seitenleiste',
  links: 'Linke Hälfte',
  rechts: 'Rechte Hälfte',
  fuss: 'Fußleiste',
};

export const BAUSTEINE = ['produktion', 'termine', 'premiere', 'heute', 'woche'] as const;
export type Baustein = (typeof BAUSTEINE)[number];
export const BAUSTEIN_TEXT: Record<Baustein, string> = {
  produktion: 'Produktion',
  termine: 'Termine',
  premiere: 'Nächste Premiere',
  heute: 'Heute',
  woche: 'Woche',
};

const optText = (max: number, name: string) =>
  z
    .string()
    .trim()
    .max(max, `${name}: höchstens ${max} Zeichen.`)
    // stored zones carry null for empty fields
    .nullable()
    .transform((v) => (v === '' || v === null ? null : v));

/** Zones as stored: media by ID, blocks with their filters. */
export const zoneSchema = z.discriminatedUnion('art', [
  z.object({ art: z.literal('medium'), medium: z.uuid('Wähle ein Medium.') }),
  z.object({
    art: z.literal('text'),
    oberzeile: optText(60, 'Oberzeile'),
    titel: z
      .string()
      .trim()
      .min(1, 'Gib einen Titel ein.')
      .max(120, 'Titel: höchstens 120 Zeichen.'),
    text: optText(400, 'Text'),
    hinweis: optText(120, 'Hinweiszeile'),
    // from 0.86.0; stored zones without them read as before
    ausrichtung: z.enum(AUSRICHTUNGEN).default('links'),
    senkrecht: z.enum(SENKRECHT).default('mitte'),
  }),
  z.object({
    art: z.literal('baustein'),
    baustein: z.enum(BAUSTEINE, 'Wähle einen Baustein.'),
    // stored without the fields of other blocks: defaults when reading
    produktion: z.uuid('Wähle eine Produktion.').nullable().default(null),
    spielstaette: optText(200, 'Spielstätte').nullable().default(null),
    sparte: optText(60, 'Sparte').nullable().default(null),
    kartenstatus: z.boolean().default(true),
    leer: z.enum(['ueberspringen', 'hinweis']).default('hinweis'),
    woche: z.enum(['diese', 'naechste']).default('diese'),
  }),
  z.object({
    art: z.literal('fuss'),
    vorstellung: z.boolean(),
    uhr: z.boolean(),
    adresse: z.boolean(),
    logo: z.boolean(),
    // from 0.86.0; stored strips without it stay left-aligned as before
    verteilung: z.enum(VERTEILUNGEN).default('links'),
  }),
]);
export type SeitenZone = z.infer<typeof zoneSchema>;

export const seiteSchema = z
  .object({
    name: z.string(),
    raster: z.enum(RASTER, 'Wähle ein Raster.'),
    dauer_s: z.coerce
      .number('Gib die Dauer in Sekunden an.')
      .int('Gib die Dauer in ganzen Sekunden an.')
      .min(SEITE_DAUER_MIN_S, `Die Dauer muss mindestens ${SEITE_DAUER_MIN_S} Sekunden sein.`)
      .max(SEITE_DAUER_MAX_S, `Die Dauer darf höchstens ${SEITE_DAUER_MAX_S} Sekunden sein.`),
    zonen: z.array(zoneSchema),
  })
  .superRefine((s, ctx) => {
    const ids = RASTER_ZONEN[s.raster];
    if (s.zonen.length !== ids.length) {
      ctx.addIssue({
        code: 'custom',
        path: ['zonen'],
        message: 'Die Zonen passen nicht zum Raster.',
      });
      return;
    }
    s.zonen.forEach((z, i) => {
      const fuss = ids[i] === 'fuss';
      if (fuss !== (z.art === 'fuss')) {
        ctx.addIssue({
          code: 'custom',
          path: ['zonen', i],
          message: fuss
            ? 'Die Fußleiste nimmt nur kleine Bausteine auf.'
            : 'Kleine Bausteine gehören in die Fußleiste.',
        });
      }
      if (z.art === 'fuss' && !z.vorstellung && !z.uhr && !z.adresse && !z.logo) {
        ctx.addIssue({
          code: 'custom',
          path: ['zonen', i],
          message: 'Wähle mindestens einen Inhalt für die Fußleiste.',
        });
      }
      if (z.art === 'baustein' && z.baustein === 'produktion' && !z.produktion) {
        ctx.addIssue({ code: 'custom', path: ['zonen', i], message: 'Wähle eine Produktion.' });
      }
    });
  });
export type SeiteEingabe = z.infer<typeof seiteSchema>;

/** Form values as sent, to show them again after an error. */
export interface SeiteRoh {
  name: string;
  raster: Raster;
  dauer_s: string;
  zonen: unknown[];
}

export type SeiteGelesen =
  | { ok: true; roh: SeiteRoh; daten: SeiteEingabe }
  | { ok: false; roh: SeiteRoh; feld: string; fehler: string };

/**
 * Reads the editor form (save, create and the live preview alike). `feld` names the field
 * of the first problem: `name`, `dauer_s` or `zone{i}`.
 */
export function seiteLesen(form: FormData): SeiteGelesen {
  const r = z.enum(RASTER).safeParse(form.get('raster'));
  const raster = r.success ? r.data : 'vollbild';
  const roh: SeiteRoh = {
    name: String(form.get('name') ?? ''),
    raster,
    dauer_s: String(form.get('dauer_s') ?? ''),
    zonen: zonenAusFormular(raster, form),
  };
  const parsed = seiteSchema.safeParse(roh);
  if (parsed.success) return { ok: true, roh, daten: parsed.data };
  const issue = parsed.error.issues[0];
  const pfad = issue?.path ?? [];
  return {
    ok: false,
    roh,
    feld: pfad[0] === 'zonen' ? `zone${String(pfad[1] ?? '')}` : String(pfad[0] ?? ''),
    fehler: issue?.message ?? 'Eingabe prüfen.',
  };
}

/** Default content of a zone: text in content zones, clock and logo in the foot. */
export function leereZone(id: string): SeitenZone {
  if (id === 'fuss')
    return {
      art: 'fuss',
      vorstellung: false,
      uhr: true,
      adresse: false,
      logo: true,
      verteilung: 'verteilt',
    };
  return {
    art: 'text',
    oberzeile: null,
    titel: '',
    text: null,
    hinweis: null,
    ausrichtung: 'links',
    senkrecht: 'mitte',
  };
}

/** Default values of a block (fields of other blocks stay neutral). */
export function leererBaustein(b: Baustein): SeitenZone {
  return {
    art: 'baustein',
    baustein: b,
    produktion: null,
    spielstaette: null,
    sparte: null,
    kartenstatus: true,
    leer: 'hinweis',
    woche: 'diese',
  };
}

/** Zones from the form fields `z{i}_…` (one set per zone of the grid). */
export function zonenAusFormular(raster: Raster, form: FormData): unknown[] {
  const wert = (n: string) => String(form.get(n) ?? '');
  const an = (n: string) => form.get(n) === 'ja';
  return RASTER_ZONEN[raster].map((id, i) => {
    const p = `z${i}_`;
    if (id === 'fuss') {
      return {
        art: 'fuss',
        vorstellung: an(`${p}vorstellung`),
        uhr: an(`${p}uhr`),
        adresse: an(`${p}adresse`),
        logo: an(`${p}logo`),
        verteilung: wert(`${p}verteilung`) || undefined,
      };
    }
    const art = wert(`${p}art`);
    if (art === 'medium') return { art, medium: wert(`${p}medium`) };
    if (art === 'baustein') {
      const leer = (x: string) => (x === '' ? null : x);
      return {
        art,
        baustein: wert(`${p}baustein`),
        produktion: leer(wert(`${p}produktion`)),
        spielstaette: wert(`${p}spielstaette`),
        sparte: wert(`${p}sparte`),
        kartenstatus: an(`${p}kartenstatus`),
        leer: wert(`${p}leer`) === 'ueberspringen' ? 'ueberspringen' : 'hinweis',
        woche: wert(`${p}woche`) === 'naechste' ? 'naechste' : 'diese',
      };
    }
    return {
      art: 'text',
      oberzeile: wert(`${p}oberzeile`),
      titel: wert(`${p}titel`),
      text: wert(`${p}text`),
      hinweis: wert(`${p}hinweis`),
      ausrichtung: wert(`${p}ausrichtung`) || undefined,
      senkrecht: wert(`${p}senkrecht`) || undefined,
    };
  });
}

/** Stored zones as read (unknown fields dropped; broken zones become empty text). */
export function zonenLesen(raster: Raster, roh: unknown): SeitenZone[] {
  const liste = Array.isArray(roh) ? roh : [];
  return RASTER_ZONEN[raster].map((id, i) => {
    const z = zoneSchema.safeParse(liste[i]);
    return z.success ? z.data : leereZone(id);
  });
}

export interface SeiteZeile {
  id: string;
  nummer: number;
  bereich_id: string;
  bereich: string;
  name: string;
  raster: Raster;
  zonen: SeitenZone[];
  dauer_ms: number;
  /** Playlists the page is in. */
  playlists: { id: string; name: string }[];
  geaendert_am: Date;
}

const SELECT_SEITE = `
  SELECT s.id, s.nummer, s.bereich_id, b.name AS bereich, s.name, s.raster, s.zonen, s.dauer_ms,
         s.geaendert_am,
         coalesce((SELECT json_agg(json_build_object('id', p.id, 'name', p.name) ORDER BY p.name)
                     FROM (SELECT DISTINCT p.id, p.name FROM folien f
                             JOIN playlist_folien pf ON pf.folie_id = f.id
                             JOIN playlists p ON p.id = pf.playlist_id
                            WHERE f.seite_id = s.id) p), '[]') AS playlists
    FROM seiten s JOIN bereiche b ON b.id = s.bereich_id`;

function zeile(r: Omit<SeiteZeile, 'zonen'> & { zonen: unknown }): SeiteZeile {
  return { ...r, zonen: zonenLesen(r.raster, r.zonen) };
}

export async function listSeiten(c: PoolClient): Promise<SeiteZeile[]> {
  const r = await c.query(`${SELECT_SEITE} ORDER BY lower(s.name), s.nummer`);
  return r.rows.map(zeile);
}

export async function getSeite(c: PoolClient, id: string): Promise<SeiteZeile | null> {
  const r = await c.query(`${SELECT_SEITE} WHERE s.id = $1`, [id]);
  return r.rows[0] ? zeile(r.rows[0]) : null;
}

/** Media of the zones must exist in the area of the page (RLS hides others anyway). */
/**
 * For the live preview of the editor (from 0.55.0): a zone that is not filled yet (no title,
 * no medium, no production) shows as „… – noch leer“, so the rest can be seen already.
 * `offen` names the first such zone and what is missing; other problems stay errors.
 */
export function seiteFuerVorschau(
  form: FormData,
): SeiteGelesen & { offen?: { index: number; fehler: string } } {
  const g = seiteLesen(form);
  let offen: { index: number; fehler: string } | undefined;
  let aktuell = g;
  const ids = RASTER_ZONEN[g.roh.raster];
  for (let n = 0; !aktuell.ok && n < ids.length; n++) {
    const i = aktuell.feld.startsWith('zone') ? Number(aktuell.feld.slice(4)) : Number.NaN;
    const id = ids[i];
    if (!Number.isInteger(i) || !id || id === 'fuss') break;
    offen ??= { index: i, fehler: aktuell.fehler };
    const zonen = [...aktuell.roh.zonen];
    zonen[i] = { ...leereZone(id), titel: `${ZONEN_TEXT[id] ?? 'Zone'} – noch leer` };
    const roh = { ...aktuell.roh, zonen };
    const parsed = seiteSchema.safeParse(roh);
    if (parsed.success) return { ok: true, roh: g.roh, daten: parsed.data, offen };
    const issue = parsed.error.issues[0];
    const pfad = issue?.path ?? [];
    aktuell = {
      ok: false,
      roh,
      feld: pfad[0] === 'zonen' ? `zone${String(pfad[1] ?? '')}` : String(pfad[0] ?? ''),
      fehler: issue?.message ?? 'Eingabe prüfen.',
    };
  }
  return aktuell.ok ? aktuell : { ...aktuell, roh: g.roh };
}

/** Media only from the area, productions only active ones from the API. */
export async function zonenPruefen(c: PoolClient, bereichId: string, zonen: SeitenZone[]) {
  for (const z of zonen) {
    if (z.art === 'medium') {
      const m = await c.query<{ status: string }>(
        'SELECT status FROM medien WHERE id = $1 AND bereich_id = $2',
        [z.medium, bereichId],
      );
      if (!m.rows[0]) throw new InhaltFehler('Das Medium gibt es in diesem Bereich nicht.');
    }
    if (z.art === 'baustein' && z.produktion) {
      const p = await c.query('SELECT 1 FROM spielplan_produktionen WHERE id = $1 AND aktiv', [
        z.produktion,
      ]);
      if (p.rowCount === 0)
        throw new InhaltFehler('Diese Produktion gibt es nicht mehr in der API.');
    }
  }
}

/** Only the fields of the chosen block are kept (clean JSON, stable manifests). */
export function zonenSpeicherform(zonen: SeitenZone[]): Record<string, unknown>[] {
  return zonen.map((z) => {
    if (z.art !== 'baustein') return { ...z };
    const grund = { art: z.art, baustein: z.baustein };
    switch (z.baustein) {
      case 'produktion':
        return { ...grund, produktion: z.produktion };
      case 'termine':
        return {
          ...grund,
          produktion: z.produktion,
          spielstaette: z.spielstaette,
          sparte: z.sparte,
          kartenstatus: z.kartenstatus,
        };
      case 'premiere':
        return { ...grund, sparte: z.sparte };
      case 'heute':
        return { ...grund, spielstaette: z.spielstaette, leer: z.leer };
      case 'woche':
        return { ...grund, woche: z.woche };
    }
  });
}

export async function createSeite(
  c: PoolClient,
  bereichId: string,
  e: SeiteEingabe,
  von: Handelnd,
  ip: string | null,
): Promise<{ id: string }> {
  const name = namePruefen(e.name, 80);
  await funktionPruefen(c, bereichId, 'seiten');
  await zonenPruefen(c, bereichId, e.zonen);
  const r = await c.query<{ id: string; nummer: number }>(
    `INSERT INTO seiten (bereich_id, name, raster, zonen, dauer_ms, erstellt_von)
     VALUES ($1, $2, $3, $4, $5, $6) RETURNING id, nummer`,
    [
      bereichId,
      name,
      e.raster,
      JSON.stringify(zonenSpeicherform(e.zonen)),
      e.dauer_s * 1000,
      von.id,
    ],
  );
  const s = r.rows[0]!;
  await writeAudit(c, {
    benutzer: von,
    bereichId,
    modul: 'inhalte',
    aktion: 'seite_angelegt',
    objekt: seitenKuerzel(s.nummer),
    ergebnis: 'ok',
    details: { name, raster: e.raster },
    ip,
  });
  return { id: s.id };
}

export async function updateSeite(
  c: PoolClient,
  id: string,
  e: SeiteEingabe,
  von: Handelnd,
  ip: string | null,
): Promise<void> {
  const alt = await getSeite(c, id);
  if (!alt) throw new InhaltFehler('Diese Seite gibt es nicht mehr.');
  const name = namePruefen(e.name, 80);
  await zonenPruefen(c, alt.bereich_id, e.zonen);
  await c.query(
    `UPDATE seiten SET name = $2, raster = $3, zonen = $4, dauer_ms = $5, geaendert_am = now()
      WHERE id = $1`,
    [id, name, e.raster, JSON.stringify(zonenSpeicherform(e.zonen)), e.dauer_s * 1000],
  );
  await writeAudit(c, {
    benutzer: von,
    bereichId: alt.bereich_id,
    modul: 'inhalte',
    aktion: 'seite_geaendert',
    objekt: seitenKuerzel(alt.nummer),
    ergebnis: 'ok',
    details: {
      vorher: { name: alt.name, raster: alt.raster },
      nachher: { name, raster: e.raster },
    },
    ip,
  });
}

/** Deletes a page that is in no playlist. */
export async function deleteSeite(
  c: PoolClient,
  id: string,
  von: Handelnd,
  ip: string | null,
): Promise<void> {
  const s = await getSeite(c, id);
  if (!s) throw new InhaltFehler('Diese Seite gibt es nicht mehr.');
  if (s.playlists.length > 0) {
    const namen = s.playlists.map((p) => `„${p.name}“`).join(', ');
    throw new InhaltFehler(`Die Seite steht in ${namen}. Nimm sie zuerst aus der Playlist.`);
  }
  await c.query('DELETE FROM seiten WHERE id = $1', [id]);
  await writeAudit(c, {
    benutzer: von,
    bereichId: s.bereich_id,
    modul: 'inhalte',
    aktion: 'seite_geloescht',
    objekt: seitenKuerzel(s.nummer),
    ergebnis: 'ok',
    details: { name: s.name },
    ip,
  });
}

/** Puts a page at the end of a playlist of the same area. */
export async function addSeite(
  c: PoolClient,
  playlistId: string,
  seiteId: string,
  von: Handelnd,
  ip: string | null,
): Promise<void> {
  const p = await c.query<{ nummer: number; bereich_id: string }>(
    'SELECT nummer, bereich_id FROM playlists WHERE id = $1',
    [playlistId],
  );
  const pl = p.rows[0];
  if (!pl) throw new InhaltFehler('Diese Playlist gibt es nicht mehr.');
  await funktionPruefen(c, pl.bereich_id, 'seiten');
  const s = await getSeite(c, seiteId);
  if (!s) throw new InhaltFehler('Diese Seite gibt es nicht mehr.');
  if (s.bereich_id !== pl.bereich_id) {
    throw new InhaltFehler('Die Seite gehört zu einem anderen Bereich als die Playlist.');
  }
  const f = await c.query<{ id: string }>(
    `INSERT INTO folien (bereich_id, art, seite_id) VALUES ($1, 'seite', $2) RETURNING id`,
    [pl.bereich_id, seiteId],
  );
  await c.query(
    `INSERT INTO playlist_folien (playlist_id, folie_id, bereich_id, position)
     SELECT $1, $2, $3, coalesce(max(position) + 1, 0) FROM playlist_folien WHERE playlist_id = $1`,
    [playlistId, f.rows[0]!.id, pl.bereich_id],
  );
  await c.query('UPDATE playlists SET geaendert_am = now() WHERE id = $1', [playlistId]);
  await writeAudit(c, {
    benutzer: von,
    bereichId: pl.bereich_id,
    modul: 'inhalte',
    aktion: 'folie_hinzugefuegt',
    objekt: playlistKuerzel(pl.nummer),
    ergebnis: 'ok',
    details: { seite: seitenKuerzel(s.nummer) },
    ip,
  });
}

/** Short description of the zones, e.g. „Bild · Text · Fuß: Uhr, Logo“. */
export function zonenText(zonen: SeitenZone[], medien: Map<string, string> = new Map()): string {
  return zonen
    .map((z) => {
      if (z.art === 'medium') return medien.get(z.medium) ?? 'Medium';
      if (z.art === 'text') return 'Text';
      if (z.art === 'baustein') return BAUSTEIN_TEXT[z.baustein];
      const teile = [
        z.vorstellung ? 'nächste Vorstellung' : null,
        z.uhr ? 'Uhr' : null,
        z.adresse ? 'Adresse' : null,
        z.logo ? 'Logo' : null,
      ].filter(Boolean);
      return `Fuß: ${teile.join(', ')}`;
    })
    .join(' · ');
}

/**
 * Media of the zones without the version a zone needs on landscape or portrait screens
 * (the player then crops the other one), as notes for the editors.
 */
export async function fassungsHinweise(c: PoolClient, s: SeiteZeile): Promise<string[]> {
  const ids = s.zonen.flatMap((z) => (z.art === 'medium' ? [z.medium] : []));
  if (ids.length === 0) return [];
  const r = await c.query<{ id: string; name: string; status: string; varianten: string[] }>(
    `SELECT m.id, m.name, m.status,
            coalesce(array_agg(v.art) FILTER (WHERE v.art IN ('quer', 'hoch')), '{}') AS varianten
       FROM medien m LEFT JOIN medien_varianten v ON v.medium_id = m.id
      WHERE m.id = ANY ($1::uuid[]) GROUP BY m.id`,
    [ids],
  );
  const hinweise: string[] = [];
  s.zonen.forEach((z, i) => {
    if (z.art !== 'medium') return;
    const m = r.rows.find((x) => x.id === z.medium);
    if (!m) {
      hinweise.push(`${ZONEN_TEXT[RASTER_ZONEN[s.raster][i]!]}: Das Medium gibt es nicht mehr.`);
      return;
    }
    if (m.status !== 'fertig' || m.varianten.length === 0) {
      hinweise.push(`„${m.name}“ ist noch nicht fertig umgerechnet.`);
      return;
    }
    for (const format of ['quer', 'hoch'] as const) {
      const noetig = zonenAusrichtung(s.raster, format, i);
      if (!m.varianten.includes(noetig)) {
        hinweise.push(
          `„${m.name}“ hat keine ${noetig === 'quer' ? 'Querformat' : 'Hochformat'}-Fassung für die ${ZONEN_TEXT[RASTER_ZONEN[s.raster][i]!]} auf ${format === 'quer' ? 'quer' : 'hochkant'} montierten Bildschirmen; dort wird die andere Fassung zugeschnitten.`,
        );
      }
    }
  });
  return [...new Set(hinweise)];
}
