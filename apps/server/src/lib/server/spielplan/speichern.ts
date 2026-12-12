// Worker side of the Spielplan-API (spec 8.1): fetch, check, store, log.
import type pg from 'pg';
import { AbrufFehler, spielplanAbrufen, type AbrufOptionen } from './abruf.ts';
import { anzahlTermine, type Ergebnis, type Termin } from './adapter.ts';
import { plausibel } from './plausibel.ts';

export interface AbrufBericht {
  ergebnis: 'ok' | 'verworfen' | 'fehler';
  meldung: string | null;
  produktionen?: number;
  termine?: number;
  neu?: number;
  geaendert?: number;
  entfernt?: number;
}

/** Days the fetch log is kept. */
export const PROTOKOLL_TAGE = 30;

function terminZeile(t: Termin, produktionId: string) {
  return {
    auff_nr: t.auffNr,
    produktion_id: produktionId,
    beginn: t.beginn.toISOString(),
    ende: t.ende?.toISOString() ?? null,
    untertitel: t.untertitel,
    terminart_id: t.terminartId,
    terminart: t.terminart,
    sparte: t.sparte,
    kartenstatus: t.kartenstatus,
    kartenstatus_id: t.kartenstatusId,
    spielstaette: t.spielstaette,
    hinweis: t.hinweis,
    musikalische_leitung: t.musikalischeLeitung,
    reihe: t.reihe,
    werbezeile: t.werbezeile,
    preis_min: t.preisMin,
    preis_max: t.preisMax,
    einfuehrung: t.einfuehrung?.toISOString() ?? null,
    einfuehrung_art: t.einfuehrungArt,
    anzeigegruppen: t.anzeigegruppen,
  };
}

type TerminZeile = ReturnType<typeof terminZeile>;

/** Comparable form of a stored or new performance (dates as milliseconds). */
function vergleich(
  z: Omit<TerminZeile, 'beginn' | 'ende' | 'einfuehrung' | 'preis_min' | 'preis_max'> & {
    beginn: unknown;
    ende: unknown;
    einfuehrung?: unknown;
    preis_min?: unknown;
    preis_max?: unknown;
  },
) {
  const zahl = (v: unknown) => (v === null || v === undefined ? null : Number(v));
  const ms = (v: unknown) =>
    v === null || v === undefined ? null : new Date(v as string).getTime();
  return JSON.stringify([
    z.produktion_id,
    ms(z.beginn),
    ms(z.ende),
    z.untertitel,
    z.terminart_id,
    z.terminart,
    z.sparte,
    z.kartenstatus,
    z.kartenstatus_id,
    z.spielstaette,
    z.hinweis,
    z.musikalische_leitung,
    z.reihe ?? null,
    z.werbezeile ?? null,
    zahl(z.preis_min),
    zahl(z.preis_max),
    ms(z.einfuehrung),
    z.einfuehrung_art ?? null,
    [...(z.anzeigegruppen ?? [])].sort(),
  ]);
}

/** Replaces the stored data with a checked result in one transaction; returns the changes. */
export async function uebernehmen(
  c: pg.PoolClient,
  e: Ergebnis,
): Promise<{ neu: number; geaendert: number; entfernt: number }> {
  const produktionen = e.produktionen.map((p) => ({
    schluessel: p.schluessel,
    titel: p.titel,
    untertitel: p.untertitel,
    kategorie: p.kategorie,
    sparte: p.sparte,
    beschreibung: p.beschreibung,
    pause: p.pause,
    bild_url: p.bildUrl,
    bildnachweis: p.bildnachweis,
    bild_alt: p.bildAlt,
    leitung: p.leitung,
    besetzung: p.besetzung,
  }));
  const { rows: ids } = await c.query<{ id: string; schluessel: string }>(
    `INSERT INTO spielplan_produktionen AS p
       (schluessel, titel, untertitel, kategorie, sparte, beschreibung, pause, bild_url,
        bildnachweis, bild_alt, leitung, besetzung)
     SELECT schluessel, titel, untertitel, kategorie, sparte, beschreibung, pause, bild_url,
            bildnachweis, bild_alt, COALESCE(leitung, '[]'), COALESCE(besetzung, '[]')
       FROM jsonb_to_recordset($1::jsonb) AS x(
         schluessel text, titel text, untertitel text, kategorie text, sparte text,
         beschreibung text, pause text, bild_url text, bildnachweis text, bild_alt text,
         leitung jsonb, besetzung jsonb)
     ON CONFLICT (schluessel) DO UPDATE SET
       titel = EXCLUDED.titel, untertitel = EXCLUDED.untertitel, kategorie = EXCLUDED.kategorie,
       sparte = EXCLUDED.sparte, beschreibung = EXCLUDED.beschreibung, pause = EXCLUDED.pause,
       bild_url = EXCLUDED.bild_url, bildnachweis = EXCLUDED.bildnachweis,
       bild_alt = EXCLUDED.bild_alt, leitung = EXCLUDED.leitung, besetzung = EXCLUDED.besetzung,
       aktiv = true,
       geaendert_am = CASE
         WHEN (p.titel, p.untertitel, p.kategorie, p.sparte, p.beschreibung, p.pause, p.bild_url,
               p.bildnachweis, p.bild_alt, p.leitung, p.besetzung, p.aktiv)
              IS DISTINCT FROM
              (EXCLUDED.titel, EXCLUDED.untertitel, EXCLUDED.kategorie, EXCLUDED.sparte,
               EXCLUDED.beschreibung, EXCLUDED.pause, EXCLUDED.bild_url, EXCLUDED.bildnachweis,
               EXCLUDED.bild_alt, EXCLUDED.leitung, EXCLUDED.besetzung, true)
         THEN now() ELSE p.geaendert_am END
     RETURNING id, schluessel`,
    [JSON.stringify(produktionen)],
  );
  const idVon = new Map(ids.map((r) => [r.schluessel, r.id]));
  await c.query(
    'UPDATE spielplan_produktionen SET aktiv = false, geaendert_am = now() WHERE aktiv AND NOT (schluessel = ANY ($1::text[]))',
    [produktionen.map((p) => p.schluessel)],
  );

  // Terminarten of this fetch with their count; hidden ones are not taken over (from
  // 0.73.0, Datenquelle › Terminarten), so they appear nowhere.
  const anzahl = new Map<string, number>();
  for (const p of e.produktionen) {
    for (const t of p.termine)
      if (t.terminart) anzahl.set(t.terminart, (anzahl.get(t.terminart) ?? 0) + 1);
  }
  await c.query(
    `INSERT INTO terminarten (terminart, termine, gesehen_am)
     SELECT key, value::int, now() FROM jsonb_each_text($1::jsonb)
     ON CONFLICT (terminart) DO UPDATE SET termine = EXCLUDED.termine, gesehen_am = now()`,
    [JSON.stringify(Object.fromEntries(anzahl))],
  );
  await c.query('UPDATE terminarten SET termine = 0 WHERE NOT (terminart = ANY ($1::text[]))', [
    [...anzahl.keys()],
  ]);
  const { rows: aus } = await c.query<{ terminart: string }>(
    'SELECT terminart FROM terminarten WHERE ausblenden',
  );
  const ausgeblendet = new Set(aus.map((r) => r.terminart));
  const neueTermine = e.produktionen.flatMap((p) =>
    p.termine
      .filter((t) => !t.terminart || !ausgeblendet.has(t.terminart))
      .map((t) => terminZeile(t, idVon.get(p.schluessel)!)),
  );
  const { rows: alte } = await c.query<TerminZeile & { beginn: Date; ende: Date | null }>(
    'SELECT * FROM spielplan_termine',
  );
  const alt = new Map(alte.map((z) => [z.auff_nr, vergleich(z)]));
  let neu = 0;
  let geaendert = 0;
  for (const z of neueTermine) {
    const vorher = alt.get(z.auff_nr);
    if (vorher === undefined) neu += 1;
    else if (vorher !== vergleich(z)) geaendert += 1;
  }
  const behalten = new Set(neueTermine.map((z) => z.auff_nr));
  const entfernt = alte.filter((z) => !behalten.has(z.auff_nr)).length;

  await c.query('DELETE FROM spielplan_termine WHERE NOT (auff_nr = ANY ($1::text[]))', [
    [...behalten],
  ]);
  await c.query(
    `INSERT INTO spielplan_termine
       (auff_nr, produktion_id, beginn, ende, untertitel, terminart_id, terminart, sparte,
        kartenstatus, kartenstatus_id, spielstaette, hinweis, musikalische_leitung, reihe,
        werbezeile, preis_min, preis_max, einfuehrung, einfuehrung_art, anzeigegruppen)
     SELECT auff_nr, produktion_id, beginn, ende, untertitel, terminart_id, terminart, sparte,
            kartenstatus, kartenstatus_id, spielstaette, hinweis, musikalische_leitung, reihe,
            werbezeile, preis_min, preis_max, einfuehrung, einfuehrung_art,
            COALESCE(anzeigegruppen, '{}')
       FROM jsonb_to_recordset($1::jsonb) AS x(
         auff_nr text, produktion_id uuid, beginn timestamptz, ende timestamptz, untertitel text,
         terminart_id text, terminart text, sparte text, kartenstatus text, kartenstatus_id integer,
         spielstaette text, hinweis text, musikalische_leitung text, reihe text, werbezeile text,
         preis_min numeric, preis_max numeric, einfuehrung timestamptz, einfuehrung_art text,
         anzeigegruppen text[])
     ON CONFLICT (auff_nr) DO UPDATE SET
       produktion_id = EXCLUDED.produktion_id, beginn = EXCLUDED.beginn, ende = EXCLUDED.ende,
       untertitel = EXCLUDED.untertitel, terminart_id = EXCLUDED.terminart_id,
       terminart = EXCLUDED.terminart, sparte = EXCLUDED.sparte,
       kartenstatus = EXCLUDED.kartenstatus, kartenstatus_id = EXCLUDED.kartenstatus_id,
       spielstaette = EXCLUDED.spielstaette, hinweis = EXCLUDED.hinweis,
       musikalische_leitung = EXCLUDED.musikalische_leitung,
       reihe = EXCLUDED.reihe, werbezeile = EXCLUDED.werbezeile,
       preis_min = EXCLUDED.preis_min, preis_max = EXCLUDED.preis_max,
       einfuehrung = EXCLUDED.einfuehrung, einfuehrung_art = EXCLUDED.einfuehrung_art,
       anzeigegruppen = EXCLUDED.anzeigegruppen`,
    [JSON.stringify(neueTermine)],
  );
  return { neu, geaendert, entfernt };
}

async function protokollieren(pool: pg.Pool, b: AbrufBericht): Promise<void> {
  await pool.query(
    `INSERT INTO api_abrufe (ergebnis, produktionen, termine, neu, geaendert, entfernt, meldung)
     VALUES ($1, $2, $3, $4, $5, $6, $7)`,
    [
      b.ergebnis,
      b.produktionen ?? null,
      b.termine ?? null,
      b.neu ?? null,
      b.geaendert ?? null,
      b.entfernt ?? null,
      b.meldung ? b.meldung.slice(0, 300) : null,
    ],
  );
  await pool.query(`DELETE FROM api_abrufe WHERE zeit < now() - make_interval(days => $1)`, [
    PROTOKOLL_TAGE,
  ]);
}

/** One fetch with check and log entry (job api.abruf). */
export async function spielplanAktualisieren(
  pool: pg.Pool,
  url: string,
  o: AbrufOptionen = {},
): Promise<AbrufBericht> {
  let e: Ergebnis;
  try {
    e = await spielplanAbrufen(url, o);
  } catch (err) {
    const meldung = err instanceof AbrufFehler ? err.message : 'Abruf fehlgeschlagen';
    const b: AbrufBericht = { ergebnis: 'fehler', meldung };
    await protokollieren(pool, b);
    return b;
  }
  const termine = anzahlTermine(e);
  const zaehlung = { produktionen: e.produktionen.length, termine };
  const { rows } = await pool.query<{ termine: number }>(
    "SELECT termine FROM api_abrufe WHERE ergebnis = 'ok' ORDER BY zeit DESC, id DESC LIMIT 1",
  );
  const pruefung = plausibel(termine, rows[0]?.termine ?? null);
  if (!pruefung.ok) {
    const b: AbrufBericht = {
      ergebnis: 'verworfen',
      meldung: `${pruefung.grund}; letzter guter Stand bleibt aktiv`,
      ...zaehlung,
    };
    await protokollieren(pool, b);
    return b;
  }
  const client = await pool.connect();
  let aenderungen: { neu: number; geaendert: number; entfernt: number };
  try {
    await client.query('BEGIN');
    aenderungen = await uebernehmen(client, e);
    await client.query('COMMIT');
  } catch (err) {
    await client.query('ROLLBACK').catch(() => undefined);
    const b: AbrufBericht = {
      ergebnis: 'fehler',
      meldung: 'Speichern fehlgeschlagen',
      ...zaehlung,
    };
    await protokollieren(pool, b);
    throw err;
  } finally {
    client.release();
  }
  const u = e.uebersprungen;
  const teile = [
    u.produktionen > 0 ? `${u.produktionen} Produktionen` : '',
    u.termine > 0 ? `${u.termine} Termine` : '',
  ].filter(Boolean);
  const b: AbrufBericht = {
    ergebnis: 'ok',
    meldung: teile.length > 0 ? `${teile.join(' und ')} nicht lesbar, übersprungen` : null,
    ...zaehlung,
    ...aenderungen,
  };
  await protokollieren(pool, b);
  return b;
}
