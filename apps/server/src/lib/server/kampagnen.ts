// Campaigns (spec 7.5): trailer or poster of a production with period, strip and frequency.
// A campaign is no playlist of its own; it takes places in the standard playlists of its
// groups (manifest builder). Here: drafts, the five steps of the assistant, checks,
// publishing and ending. Every query runs with the area context (RLS on kampagnen).
import type { Pool, PoolClient } from 'pg';
import { z } from 'zod';
import { EINBLENDUNG_MAX, endeGrund, letzterTag, ortsTag } from '@infobildschirme/manifest';
import { writeAudit } from './audit.ts';
import type { Handelnd } from './auth/einladungen.ts';
import { InhaltFehler } from './inhalte.ts';

export type Hochformat = 'datei' | 'ausschnitt' | 'fokus' | 'keins';
export type Einblendung = 'termine' | 'text' | 'keine';
export type Tageszeit = 'ganztags' | 'ab16' | 'vor_vorstellung';

export const HOCHFORMAT_TEXT: Record<Hochformat, string> = {
  datei: 'Eigene Datei',
  ausschnitt: 'Ausschnitt aus dem Querformat',
  fokus: 'Vorlage „Produktion im Fokus“',
  keins: 'Nicht zeigen',
};
export const TAGESZEIT_TEXT: Record<Tageszeit, string> = {
  ganztags: 'ganztags',
  ab16: 'ab 16 Uhr',
  vor_vorstellung: '2 Stunden vor Vorstellungsbeginn',
};
export const HAEUFIGKEITEN = [2, 3, 5] as const;
/** Area that has campaigns (spec 7.5). */
export const KAMPAGNEN_BEREICH = 'oeffentlich';

export function kampagnenKuerzel(nummer: number): string {
  return `K-${String(nummer).padStart(2, '0')}`;
}

export interface Kampagne {
  id: string;
  nummer: number;
  bereich_id: string;
  produktion_id: string;
  produktion: string | null;
  produktion_untertitel: string | null;
  produktion_aktiv: boolean;
  status: 'entwurf' | 'veroeffentlicht' | 'beendet';
  start: string;
  ende: string | null;
  rechte_bis: string | null;
  quer_medium_id: string | null;
  hochformat: Hochformat;
  hoch_medium_id: string | null;
  einblendung: Einblendung;
  einblendung_text: string | null;
  kartenstatus: boolean;
  gruppen: string[];
  haeufigkeit: 2 | 3 | 5;
  tageszeit: Tageszeit;
  verteilung: 'sofort' | 'nacht';
  aktiv_ab: Date | null;
  veroeffentlicht_am: Date | null;
  beendet_am: Date | null;
  beendet_grund: string | null;
  /** Day of the last upcoming performance (local), null without any. */
  letzte_vorstellung: string | null;
  /** Upcoming performances */
  termine: number;
}

const SELECT = `
  SELECT k.id, k.nummer, k.bereich_id, k.produktion_id, p.titel AS produktion,
         p.untertitel AS produktion_untertitel, coalesce(p.aktiv, false) AS produktion_aktiv,
         k.status, to_char(k.start, 'YYYY-MM-DD') AS start, to_char(k.ende, 'YYYY-MM-DD') AS ende,
         to_char(k.rechte_bis, 'YYYY-MM-DD') AS rechte_bis, k.quer_medium_id, k.hochformat,
         k.hoch_medium_id, k.einblendung, k.einblendung_text, k.kartenstatus,
         k.gruppen::text[] AS gruppen, k.haeufigkeit, k.tageszeit, k.verteilung, k.aktiv_ab,
         k.veroeffentlicht_am, k.beendet_am, k.beendet_grund,
         (SELECT to_char(max(t.beginn AT TIME ZONE 'Europe/Berlin'), 'YYYY-MM-DD')
            FROM spielplan_termine t WHERE t.produktion_id = k.produktion_id AND t.beginn > now())
           AS letzte_vorstellung,
         (SELECT count(*)::int FROM spielplan_termine t
           WHERE t.produktion_id = k.produktion_id AND t.beginn > now()) AS termine
    FROM kampagnen k LEFT JOIN spielplan_produktionen p ON p.id = k.produktion_id`;

export async function getKampagne(c: PoolClient, id: string): Promise<Kampagne | null> {
  const r = await c.query<Kampagne>(`${SELECT} WHERE k.id = $1`, [id]);
  return r.rows[0] ?? null;
}

export async function listKampagnen(c: PoolClient): Promise<Kampagne[]> {
  const r = await c.query<Kampagne>(
    `${SELECT} ORDER BY CASE k.status WHEN 'veroeffentlicht' THEN 0 WHEN 'entwurf' THEN 1 ELSE 2 END,
                        k.start DESC, k.nummer DESC`,
  );
  return r.rows;
}

const datum = (name: string) =>
  z
    .string()
    .regex(/^\d{4}-\d{2}-\d{2}$/, `${name}: Gib ein Datum ein.`)
    .refine((d) => {
      const t = new Date(`${d}T00:00:00Z`);
      return !Number.isNaN(t.getTime()) && t.toISOString().slice(0, 10) === d;
    }, `${name}: Dieses Datum gibt es nicht.`);

export const grunddatenSchema = z
  .object({
    produktion: z.uuid('Wähle eine Produktion.'),
    start: datum('Start'),
    ende: z.union([z.literal(''), datum('Ende')]).transform((v) => (v === '' ? null : v)),
  })
  .refine((g) => g.ende === null || g.ende >= g.start, {
    message: 'Das Ende liegt vor dem Start.',
    path: ['ende'],
  });

export const materialSchema = z
  .object({
    quer: z.uuid('Wähle das Querformat oder lade es hoch.'),
    hochformat: z.enum(
      ['datei', 'ausschnitt', 'fokus', 'keins'],
      'Wähle, was im Hochformat läuft.',
    ),
    hoch: z.union([z.literal(''), z.uuid()]).transform((v) => (v === '' ? null : v)),
    rechte: datum('Rechte bis'),
  })
  .refine((m) => m.hochformat !== 'datei' || m.hoch !== null, {
    message: 'Wähle die Datei im Hochformat oder lade sie hoch.',
    path: ['hoch'],
  });

export const einblendungSchema = z
  .object({
    einblendung: z.enum(['termine', 'text', 'keine'], 'Wähle eine Einblendung.'),
    text: z
      .string()
      .trim()
      .max(EINBLENDUNG_MAX, `Der Text darf höchstens ${EINBLENDUNG_MAX} Zeichen haben.`)
      .transform((v) => (v === '' ? null : v.replace(/\s+/g, ' '))),
    kartenstatus: z.boolean(),
  })
  .refine((e) => e.einblendung !== 'text' || e.text !== null, {
    message: 'Gib den Text der Einblendung ein.',
    path: ['text'],
  });

export const verteilungSchema = z.object({
  gruppen: z.array(z.uuid()).min(1, 'Wähle mindestens eine Gruppe.').max(200),
  haeufigkeit: z.coerce
    .number()
    .refine((n) => (HAEUFIGKEITEN as readonly number[]).includes(n), 'Wähle die Häufigkeit.'),
  tageszeit: z.enum(['ganztags', 'ab16', 'vor_vorstellung'], 'Wähle die Tageszeit.'),
});

async function audit(
  c: PoolClient,
  k: { id: string; nummer: number; bereich_id: string },
  aktion: string,
  von: Handelnd,
  ip: string | null,
  details?: Record<string, unknown>,
) {
  await writeAudit(c, {
    benutzer: von,
    bereichId: k.bereich_id,
    modul: 'kampagnen',
    aktion,
    objekt: kampagnenKuerzel(k.nummer),
    ergebnis: 'ok',
    details,
    ip,
  });
}

async function produktionPruefen(c: PoolClient, id: string): Promise<void> {
  const r = await c.query('SELECT 1 FROM spielplan_produktionen WHERE id = $1 AND aktiv', [id]);
  if (r.rowCount === 0) {
    throw new InhaltFehler('Diese Produktion gibt es im Spielplan nicht mehr. Wähle eine andere.');
  }
}

/** Step 1 for a new campaign: a draft in the area. */
export async function kampagneAnlegen(
  c: PoolClient,
  bereichId: string,
  g: z.infer<typeof grunddatenSchema>,
  von: Handelnd,
  ip: string | null,
): Promise<{ id: string }> {
  // Campaigns belong to area „Öffentlich“ (spec 7.5).
  const b = await c.query<{ kuerzel: string }>('SELECT kuerzel FROM bereiche WHERE id = $1', [
    bereichId,
  ]);
  if (b.rows[0]?.kuerzel !== KAMPAGNEN_BEREICH) {
    throw new InhaltFehler('Kampagnen gibt es nur im Bereich „Öffentlich“.');
  }
  await produktionPruefen(c, g.produktion);
  const r = await c.query<{ id: string; nummer: number; bereich_id: string }>(
    `INSERT INTO kampagnen (bereich_id, produktion_id, start, ende, erstellt_von)
     VALUES ($1, $2, $3, $4, $5) RETURNING id, nummer, bereich_id`,
    [bereichId, g.produktion, g.start, g.ende, von.id],
  );
  const k = r.rows[0]!;
  await audit(c, k, 'angelegt', von, ip, { produktion: g.produktion });
  return { id: k.id };
}

async function zeile(c: PoolClient, id: string) {
  const k = await getKampagne(c, id);
  if (!k) throw new InhaltFehler('Diese Kampagne gibt es nicht mehr.');
  if (k.status === 'beendet') throw new InhaltFehler('Diese Kampagne ist beendet.');
  return k;
}

async function aendern(
  c: PoolClient,
  k: Kampagne,
  set: string,
  werte: unknown[],
  von: Handelnd,
  ip: string | null,
  schritt: string,
) {
  await c.query(`UPDATE kampagnen SET ${set}, geaendert_am = now() WHERE id = $1`, [
    k.id,
    ...werte,
  ]);
  // Drafts are not logged step by step; changes of published ones are.
  if (k.status === 'veroeffentlicht') await audit(c, k, 'geaendert', von, ip, { schritt });
}

export async function grunddatenSpeichern(
  c: PoolClient,
  id: string,
  g: z.infer<typeof grunddatenSchema>,
  von: Handelnd,
  ip: string | null,
): Promise<void> {
  const k = await zeile(c, id);
  if (g.produktion !== k.produktion_id) await produktionPruefen(c, g.produktion);
  await aendern(
    c,
    k,
    'produktion_id = $2, start = $3, ende = $4',
    [g.produktion, g.start, g.ende],
    von,
    ip,
    'grunddaten',
  );
}

interface MediumFormat {
  id: string;
  art: 'bild' | 'video';
  status: string;
  quer: boolean;
  hoch: boolean;
}

async function medium(c: PoolClient, id: string, bereichId: string): Promise<MediumFormat> {
  const r = await c.query<MediumFormat>(
    `SELECT m.id, m.art, m.status,
            EXISTS (SELECT 1 FROM medien_varianten v WHERE v.medium_id = m.id AND v.art = 'quer') AS quer,
            EXISTS (SELECT 1 FROM medien_varianten v WHERE v.medium_id = m.id AND v.art = 'hoch') AS hoch
       FROM medien m WHERE m.id = $1 AND m.bereich_id = $2`,
    [id, bereichId],
  );
  const m = r.rows[0];
  if (!m) throw new InhaltFehler('Dieses Medium gibt es in diesem Bereich nicht.');
  return m;
}

export async function materialSpeichern(
  c: PoolClient,
  id: string,
  m: z.infer<typeof materialSchema>,
  von: Handelnd,
  ip: string | null,
): Promise<void> {
  const k = await zeile(c, id);
  const quer = await medium(c, m.quer, k.bereich_id);
  // A converted video plays only in its own format.
  if (quer.art === 'video' && quer.status === 'fertig' && !quer.quer) {
    throw new InhaltFehler(
      'Dieses Video ist im Hochformat. Wähle für das Querformat ein Video im Querformat.',
    );
  }
  if (m.hochformat === 'datei' && m.hoch) {
    const hoch = await medium(c, m.hoch, k.bereich_id);
    if (hoch.art === 'video' && hoch.status === 'fertig' && !hoch.hoch) {
      throw new InhaltFehler(
        'Dieses Video ist im Querformat. Wähle für das Hochformat ein Video im Hochformat.',
      );
    }
  }
  // Cut of a landscape video: the worker computes the portrait version once (spec 7.5).
  if (m.hochformat === 'ausschnitt' && quer.art === 'video') {
    await c.query(
      `UPDATE medien SET hoch_ausschnitt = true,
              status = CASE WHEN status IN ('fertig', 'fehler') AND NOT hoch_ausschnitt THEN 'neu' ELSE status END,
              geaendert_am = now()
        WHERE id = $1 AND NOT hoch_ausschnitt`,
      [quer.id],
    );
  }
  await aendern(
    c,
    k,
    'quer_medium_id = $2, hochformat = $3, hoch_medium_id = $4, rechte_bis = $5',
    [m.quer, m.hochformat, m.hochformat === 'datei' ? m.hoch : null, m.rechte],
    von,
    ip,
    'material',
  );
}

export async function einblendungSpeichern(
  c: PoolClient,
  id: string,
  e: z.infer<typeof einblendungSchema>,
  von: Handelnd,
  ip: string | null,
): Promise<void> {
  const k = await zeile(c, id);
  await aendern(
    c,
    k,
    'einblendung = $2, einblendung_text = $3, kartenstatus = $4',
    [e.einblendung, e.einblendung === 'text' ? e.text : null, e.kartenstatus],
    von,
    ip,
    'einblendung',
  );
}

export async function verteilungSpeichern(
  c: PoolClient,
  id: string,
  v: z.infer<typeof verteilungSchema>,
  von: Handelnd,
  ip: string | null,
): Promise<void> {
  const k = await zeile(c, id);
  const r = await c.query<{ n: number }>(
    'SELECT count(*)::int AS n FROM gruppen WHERE id = ANY ($1::uuid[]) AND bereich_id = $2',
    [v.gruppen, k.bereich_id],
  );
  if (r.rows[0]!.n !== new Set(v.gruppen).size) {
    throw new InhaltFehler('Wähle nur Gruppen dieses Bereichs.');
  }
  await aendern(
    c,
    k,
    'gruppen = $2::uuid[], haeufigkeit = $3, tageszeit = $4',
    [[...new Set(v.gruppen)], v.haeufigkeit, v.tageszeit],
    von,
    ip,
    'verteilung',
  );
}

export interface KampagnenHinweis {
  schwere: 'fehler' | 'warnung' | 'info';
  text: string;
  /** Step to fix it */
  schritt: 'grunddaten' | 'material' | 'einblendung' | 'verteilung' | null;
}

/** Facts the check needs beyond the campaign row. */
export interface PruefDaten {
  quer: MediumFormat | null;
  hoch: MediumFormat | null;
  /** Screens in portrait of the chosen groups (names), for „nicht zeigen“ */
  hochBildschirme: string[];
  /** Other open campaigns of the same production */
  andere: number;
  heute: string;
}

export async function pruefDaten(
  c: PoolClient,
  k: Kampagne,
  jetzt = new Date(),
): Promise<PruefDaten> {
  const m = async (id: string | null) => {
    if (!id) return null;
    try {
      return await medium(c, id, k.bereich_id);
    } catch {
      return null;
    }
  };
  const hoch = await c.query<{ name: string }>(
    `SELECT b.name FROM bildschirme b
      WHERE b.gruppe_id = ANY ($1::uuid[]) AND b.ausrichtung = 'hoch' AND b.ausgemustert_am IS NULL
      ORDER BY b.name`,
    [k.gruppen],
  );
  const andere = await c.query<{ n: number }>(
    `SELECT count(*)::int AS n FROM kampagnen
      WHERE produktion_id = $1 AND id <> $2 AND status <> 'beendet'`,
    [k.produktion_id, k.id],
  );
  return {
    quer: await m(k.quer_medium_id),
    hoch: await m(k.hoch_medium_id),
    hochBildschirme: hoch.rows.map((r) => r.name),
    andere: andere.rows[0]!.n,
    heute: ortsTag(jetzt),
  };
}

const deDatum = (d: string) =>
  `${Number(d.slice(8, 10))}.${Number(d.slice(5, 7))}.${d.slice(0, 4)}`;

/**
 * Step 5 (spec 7.5): what is missing (red, blocks publishing), and what to know about the
 * portrait format and the rights (yellow/blue).
 */
export function kampagnePruefen(k: Kampagne, d: PruefDaten): KampagnenHinweis[] {
  const h: KampagnenHinweis[] = [];
  const fehler = (text: string, schritt: KampagnenHinweis['schritt']) =>
    h.push({ schwere: 'fehler', text, schritt });
  if (!k.produktion_aktiv) fehler('Die Produktion ist nicht mehr im Spielplan.', 'grunddaten');
  else if (k.termine === 0)
    fehler('Die Produktion hat keine kommenden Vorstellungen.', 'grunddaten');
  if (!k.quer_medium_id || !d.quer) fehler('Das Querformat fehlt.', 'material');
  else if (d.quer.status === 'fehler')
    fehler('Das Querformat ließ sich nicht umrechnen.', 'material');
  else if (d.quer.art === 'video' && d.quer.status === 'fertig' && !d.quer.quer) {
    fehler('Das Video für das Querformat ist im Hochformat.', 'material');
  }
  if (k.hochformat === 'datei' && (!k.hoch_medium_id || !d.hoch)) {
    fehler('Die Datei im Hochformat fehlt.', 'material');
  }
  if (!k.rechte_bis) fehler('„Rechte bis“ fehlt.', 'material');
  else if (k.rechte_bis < d.heute)
    fehler(`Die Rechte sind am ${deDatum(k.rechte_bis)} abgelaufen.`, 'material');
  if (k.gruppen.length === 0) fehler('Wähle mindestens eine Gruppe.', 'verteilung');
  const letzte = letzterTag(k.ende, k.letzte_vorstellung, k.rechte_bis);
  if (letzte && letzte < k.start) fehler('Die Kampagne endet vor ihrem Start.', 'grunddaten');

  if (d.quer && d.quer.status !== 'fertig' && d.quer.status !== 'fehler') {
    h.push({
      schwere: 'warnung',
      text: 'Das Querformat wird noch umgerechnet. Die Bildschirme zeigen die Kampagne, sobald es fertig ist.',
      schritt: 'material',
    });
  }
  if (k.hochformat === 'keins' && d.hochBildschirme.length > 0) {
    h.push({
      schwere: 'warnung',
      text: `Im Hochformat nicht gezeigt – betrifft ${d.hochBildschirme.length === 1 ? 'den Bildschirm' : `${d.hochBildschirme.length} Bildschirme`}: ${d.hochBildschirme.join(', ')}.`,
      schritt: 'material',
    });
  }
  if (k.hochformat === 'ausschnitt' && d.quer?.art === 'video') {
    h.push({
      schwere: 'info',
      text: 'Hochformat als Ausschnitt aus dem Video: Der Worker rechnet ihn einmal um den Fokuspunkt des Mediums; kleine Details können unscharf werden.',
      schritt: 'material',
    });
  }
  if (k.rechte_bis && endeGrund(k.ende, k.letzte_vorstellung, k.rechte_bis) === 'rechte') {
    h.push({
      schwere: 'info',
      text: `Endet am Rechte-Ende (${deDatum(k.rechte_bis)}), vor der letzten Vorstellung.`,
      schritt: 'material',
    });
  }
  if (d.andere > 0) {
    h.push({
      schwere: 'info',
      text: `Für diese Produktion gibt es ${d.andere === 1 ? 'eine weitere Kampagne' : `${d.andere} weitere Kampagnen`}.`,
      schritt: null,
    });
  }
  return h;
}

/** Next night window (1 o'clock local) after `jetzt`, for distribution „nachts“. */
const ortsZeit = new Intl.DateTimeFormat('sv-SE', {
  timeZone: 'Europe/Berlin',
  year: 'numeric',
  month: '2-digit',
  day: '2-digit',
  hour: '2-digit',
  minute: '2-digit',
  hourCycle: 'h23',
});

export function naechsteNacht(jetzt: Date): Date {
  for (let tage = 0; tage < 3; tage += 1) {
    const t = ortsTag(new Date(jetzt.getTime() + tage * 86_400_000));
    // 01:00 local: try both offsets of Europe/Berlin and keep the one that is 01:00 there.
    for (const off of ['+01:00', '+02:00']) {
      const z = new Date(`${t}T01:00:00${off}`);
      if (ortsZeit.format(z) === `${t} 01:00` && z > jetzt) return z;
    }
  }
  return new Date(jetzt.getTime() + 86_400_000);
}

export async function veroeffentlichen(
  c: PoolClient,
  id: string,
  verteilung: 'sofort' | 'nacht',
  von: Handelnd,
  ip: string | null,
  jetzt = new Date(),
): Promise<void> {
  const k = await zeile(c, id);
  const h = kampagnePruefen(k, await pruefDaten(c, k, jetzt));
  const f = h.find((x) => x.schwere === 'fehler');
  if (f) throw new InhaltFehler(`Noch nicht vollständig: ${f.text}`);
  const ab = verteilung === 'nacht' ? naechsteNacht(jetzt) : jetzt;
  await c.query(
    `UPDATE kampagnen SET status = 'veroeffentlicht', verteilung = $2, aktiv_ab = $3,
            veroeffentlicht_am = coalesce(veroeffentlicht_am, now()), geaendert_am = now()
      WHERE id = $1`,
    [k.id, verteilung, ab],
  );
  await audit(c, k, 'veroeffentlicht', von, ip, { verteilung });
}

export async function beendenVonHand(
  c: PoolClient,
  id: string,
  von: Handelnd,
  ip: string | null,
): Promise<void> {
  const k = await zeile(c, id);
  if (k.status !== 'veroeffentlicht')
    throw new InhaltFehler('Nur veröffentlichte Kampagnen lassen sich beenden.');
  await c.query(
    `UPDATE kampagnen SET status = 'beendet', beendet_am = now(), beendet_grund = 'hand', geaendert_am = now()
      WHERE id = $1`,
    [k.id],
  );
  await audit(c, k, 'beendet', von, ip, { grund: 'hand' });
}

export async function entwurfLoeschen(
  c: PoolClient,
  id: string,
  von: Handelnd,
  ip: string | null,
): Promise<void> {
  const k = await getKampagne(c, id);
  if (!k) throw new InhaltFehler('Diese Kampagne gibt es nicht mehr.');
  if (k.status !== 'entwurf') throw new InhaltFehler('Nur Entwürfe lassen sich löschen.');
  await c.query('DELETE FROM kampagnen WHERE id = $1', [k.id]);
  await audit(c, k, 'geloescht', von, ip);
}

/**
 * Job `kampagnen.beenden` (hourly, spec 7.5): ends published campaigns after their last
 * day (own end, last performance or rights, whichever is first) or when the production
 * left the Spielplan. Runs as the worker (all areas).
 */
export async function kampagnenBeenden(c: Pool | PoolClient, jetzt = new Date()): Promise<number> {
  const heute = ortsTag(jetzt);
  const r = await c.query<Kampagne>(`${SELECT} WHERE k.status = 'veroeffentlicht'`);
  let n = 0;
  for (const k of r.rows) {
    let grund: string | null = null;
    if (!k.produktion_aktiv) grund = 'produktion';
    else {
      const letzte = letzterTag(k.ende, k.letzte_vorstellung, k.rechte_bis);
      // Without upcoming performances the last one has begun or passed.
      if (k.letzte_vorstellung === null) grund = 'vorstellung';
      else if (letzte && letzte < heute)
        grund = endeGrund(k.ende, k.letzte_vorstellung, k.rechte_bis);
    }
    if (!grund) continue;
    await c.query(
      `UPDATE kampagnen SET status = 'beendet', beendet_am = now(), beendet_grund = $2, geaendert_am = now()
        WHERE id = $1 AND status = 'veroeffentlicht'`,
      [k.id, grund],
    );
    await writeAudit(c, {
      benutzer: null,
      bereichId: k.bereich_id,
      modul: 'kampagnen',
      aktion: 'beendet',
      objekt: kampagnenKuerzel(k.nummer),
      ergebnis: 'ok',
      details: { grund },
      ip: null,
    });
    n += 1;
  }
  return n;
}

/**
 * Distribution of published campaigns (spec 7.5, „bereit auf 17 von 18“): screens of their
 * groups, and those whose player runs the current manifest that contains the campaign (the
 * player switches only when all files are complete).
 */
export async function verteilungsstand(
  c: PoolClient,
  ids: string[],
): Promise<Map<string, { bereit: number; gesamt: number }>> {
  const r = await c.query<{ id: string; bereit: number; gesamt: number }>(
    `SELECT k.id,
            count(b.id)::int AS gesamt,
            count(b.id) FILTER (
              WHERE m.version = b.messwerte->>'manifest_version'
                AND strpos(m.inhalt, k.id::text) > 0)::int AS bereit
       FROM kampagnen k
       LEFT JOIN bildschirme b ON b.gruppe_id = ANY (k.gruppen) AND b.ausgemustert_am IS NULL
       LEFT JOIN manifeste m ON m.bildschirm_id = b.id
      WHERE k.id = ANY ($1::uuid[])
      GROUP BY k.id`,
    [ids],
  );
  return new Map(r.rows.map((x) => [x.id, { bereit: x.bereit, gesamt: x.gesamt }]));
}

export interface ProduktionFuerKampagne {
  id: string;
  titel: string;
  untertitel: string | null;
  termine: number;
  /** Day of the last upcoming performance (local) */
  letzte: string | null;
  /** Only performances today are left */
  nur_heute: boolean;
  /** Open campaigns of the production (visible ones) */
  kampagnen: number;
}

/** Productions with upcoming performances for step 1. */
export async function produktionenFuerKampagne(c: PoolClient): Promise<ProduktionFuerKampagne[]> {
  const r = await c.query<ProduktionFuerKampagne>(
    `SELECT p.id, p.titel, p.untertitel, count(t.*)::int AS termine,
            to_char(max(t.beginn AT TIME ZONE 'Europe/Berlin'), 'YYYY-MM-DD') AS letzte,
            bool_and((t.beginn AT TIME ZONE 'Europe/Berlin')::date = (now() AT TIME ZONE 'Europe/Berlin')::date) AS nur_heute,
            (SELECT count(*)::int FROM kampagnen k WHERE k.produktion_id = p.id AND k.status <> 'beendet') AS kampagnen
       FROM spielplan_produktionen p
       JOIN spielplan_termine t ON t.produktion_id = p.id AND t.beginn > now()
      WHERE p.aktiv
      GROUP BY p.id
      ORDER BY lower(p.titel), lower(coalesce(p.untertitel, ''))`,
  );
  return r.rows;
}

/** Groups of the area for step 4, with their screens. */
export async function gruppenFuerKampagne(
  c: PoolClient,
  bereichId: string,
): Promise<{ id: string; name: string; bildschirme: number; hoch: number }[]> {
  const r = await c.query<{ id: string; name: string; bildschirme: number; hoch: number }>(
    `SELECT g.id, g.name,
            count(b.id)::int AS bildschirme,
            count(b.id) FILTER (WHERE b.ausrichtung = 'hoch')::int AS hoch
       FROM gruppen g
       LEFT JOIN bildschirme b ON b.gruppe_id = g.id AND b.ausgemustert_am IS NULL
      WHERE g.bereich_id = $1
      GROUP BY g.id ORDER BY lower(g.name)`,
    [bereichId],
  );
  return r.rows;
}

/** Media of the area for step 2. */
export async function medienFuerKampagne(
  c: PoolClient,
  bereichId: string,
): Promise<
  {
    id: string;
    name: string;
    art: 'bild' | 'video';
    status: string;
    quer: boolean;
    hoch: boolean;
  }[]
> {
  const r = await c.query<{
    id: string;
    name: string;
    art: 'bild' | 'video';
    status: string;
    quer: boolean;
    hoch: boolean;
  }>(
    `SELECT m.id, m.name, m.art, m.status,
            EXISTS (SELECT 1 FROM medien_varianten v WHERE v.medium_id = m.id AND v.art = 'quer') AS quer,
            EXISTS (SELECT 1 FROM medien_varianten v WHERE v.medium_id = m.id AND v.art = 'hoch') AS hoch
       FROM medien m WHERE m.bereich_id = $1 AND m.status <> 'fehler'
      ORDER BY m.erstellt_am DESC, m.nummer DESC`,
    [bereichId],
  );
  return r.rows;
}

/** Upcoming performances of a production for the strip (spec 7.5). */
export async function termineFuerEinblendung(
  c: Pool | PoolClient,
  produktionId: string,
): Promise<{ beginn: string; terminart: string | null; kartenstatus_roh: string | null }[]> {
  const r = await c.query<{
    beginn: string;
    terminart: string | null;
    kartenstatus_roh: string | null;
  }>(
    `SELECT to_char(beginn AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS"Z"') AS beginn, terminart,
            kartenstatus AS kartenstatus_roh
       FROM spielplan_termine WHERE produktion_id = $1 AND beginn > now()
      ORDER BY beginn, auff_nr LIMIT 60`,
    [produktionId],
  );
  return r.rows;
}
