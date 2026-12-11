// Read side of the Spielplan data for the admin UI (spec 8.1, 8.2). Runs with the app role.
import type { PoolClient } from 'pg';
import { writeAudit } from '../audit.ts';
import type { Handelnd } from '../auth/einladungen.ts';

export interface Abruf {
  id: string;
  zeit: Date;
  ergebnis: 'ok' | 'verworfen' | 'fehler';
  produktionen: number | null;
  termine: number | null;
  neu: number | null;
  geaendert: number | null;
  entfernt: number | null;
  meldung: string | null;
}

export async function abrufProtokoll(c: PoolClient, anzahl = 20): Promise<Abruf[]> {
  const { rows } = await c.query<Abruf>(
    `SELECT id::text, zeit, ergebnis, produktionen, termine, neu, geaendert, entfernt, meldung
       FROM api_abrufe ORDER BY zeit DESC, id DESC LIMIT $1`,
    [anzahl],
  );
  return rows;
}

export interface Stand {
  letzterAbruf: Abruf | null;
  letzterGuter: Date | null;
  produktionen: number;
  kommendeTermine: number;
}

export async function spielplanStand(c: PoolClient): Promise<Stand> {
  const [letzter] = await abrufProtokoll(c, 1);
  const { rows } = await c.query<{ gut: Date | null; produktionen: number; termine: number }>(
    `SELECT (SELECT max(zeit) FROM api_abrufe WHERE ergebnis = 'ok') AS gut,
            (SELECT count(*)::int FROM spielplan_produktionen WHERE aktiv) AS produktionen,
            (SELECT count(*)::int FROM spielplan_termine WHERE coalesce(ende, beginn) >= now()) AS termine`,
  );
  return {
    letzterAbruf: letzter ?? null,
    letzterGuter: rows[0]?.gut ?? null,
    produktionen: rows[0]?.produktionen ?? 0,
    kommendeTermine: rows[0]?.termine ?? 0,
  };
}

/** Minutes after which a missing good fetch counts as a problem (job runs every 5). */
export const ALTER_WARNUNG_MIN = 30;

/** Warning for the overview (IT): last fetch failed or no good fetch for a while. */
export function standWarnung(s: Stand, jetzt = new Date()): string | null {
  if (!s.letzterAbruf) return null;
  if (s.letzterAbruf.ergebnis !== 'ok') {
    const art = s.letzterAbruf.ergebnis === 'verworfen' ? 'verworfen' : 'fehlgeschlagen';
    return `Letzter Abruf ${art}: ${s.letzterAbruf.meldung ?? 'ohne Meldung'}. Es laufen die zuletzt bekannten Daten.`;
  }
  if (s.letzterGuter && jetzt.getTime() - s.letzterGuter.getTime() > ALTER_WARNUNG_MIN * 60_000) {
    return `Seit über ${ALTER_WARNUNG_MIN} Minuten kein Abruf. Läuft der Worker?`;
  }
  return null;
}

export interface Abdeckung {
  feld: string;
  pflicht: boolean;
  genutzt: string;
  vorhanden: number;
  von: number;
}

/**
 * Coverage per field of our model (spec 8.2) over the active productions with upcoming
 * performances, and over the upcoming performances.
 */
export async function abdeckung(c: PoolClient): Promise<Abdeckung[]> {
  const { rows } = await c.query<Record<string, number>>(
    `WITH p AS (
       SELECT * FROM spielplan_produktionen sp
        WHERE aktiv AND EXISTS (SELECT 1 FROM spielplan_termine t
                                 WHERE t.produktion_id = sp.id AND coalesce(t.ende, t.beginn) >= now())),
     t AS (SELECT * FROM spielplan_termine WHERE coalesce(ende, beginn) >= now())
     SELECT (SELECT count(*) FROM p)::int AS p,
            (SELECT count(*) FROM p WHERE untertitel IS NOT NULL)::int AS untertitel,
            (SELECT count(*) FROM p WHERE jsonb_array_length(leitung) > 0)::int AS leitung,
            (SELECT count(*) FROM p WHERE jsonb_array_length(besetzung) > 0)::int AS besetzung,
            (SELECT count(*) FROM p WHERE bild_url IS NOT NULL)::int AS bild,
            (SELECT count(*) FROM p WHERE bild_url IS NOT NULL)::int AS mit_bild,
            (SELECT count(*) FROM p WHERE bild_url IS NOT NULL AND bildnachweis IS NOT NULL)::int AS bildnachweis,
            (SELECT count(*) FROM p WHERE beschreibung IS NOT NULL)::int AS beschreibung,
            (SELECT count(*) FROM t)::int AS t,
            (SELECT count(*) FROM t WHERE spielstaette IS NOT NULL)::int AS spielstaette,
            (SELECT count(*) FROM t WHERE ende IS NOT NULL)::int AS ende,
            (SELECT count(*) FROM t WHERE terminart IS NOT NULL)::int AS terminart,
            (SELECT count(*) FROM t WHERE kartenstatus IS NOT NULL)::int AS kartenstatus,
            (SELECT count(*) FROM t WHERE reihe IS NOT NULL)::int AS reihe,
            (SELECT count(*) FROM t WHERE werbezeile IS NOT NULL)::int AS werbezeile,
            (SELECT count(*) FROM t WHERE preis_min IS NOT NULL)::int AS preis,
            (SELECT count(*) FROM t WHERE einfuehrung IS NOT NULL)::int AS einfuehrung,
            (SELECT count(*) FROM t WHERE cardinality(anzeigegruppen) > 0)::int AS anzeigegruppen`,
  );
  const r = rows[0]!;
  const p = r.p ?? 0;
  const t = r.t ?? 0;
  return [
    {
      feld: 'Titel',
      pflicht: true,
      genutzt: 'Fokus, Premiere, Heute, Woche',
      vorhanden: p,
      von: p,
    },
    {
      feld: 'Untertitel',
      pflicht: false,
      genutzt: 'Fokus, Premiere',
      vorhanden: r.untertitel ?? 0,
      von: p,
    },
    { feld: 'Leitungsteam', pflicht: false, genutzt: 'Fokus', vorhanden: r.leitung ?? 0, von: p },
    { feld: 'Besetzung', pflicht: false, genutzt: 'Fokus', vorhanden: r.besetzung ?? 0, von: p },
    { feld: 'Bild', pflicht: true, genutzt: 'Fokus, Premiere', vorhanden: r.bild ?? 0, von: p },
    {
      feld: 'Bildnachweis',
      pflicht: true,
      genutzt: 'überall mit Bild',
      vorhanden: r.bildnachweis ?? 0,
      von: r.mit_bild ?? 0,
    },
    {
      feld: 'Beschreibung',
      pflicht: false,
      genutzt: 'Fokus (Hochformat)',
      vorhanden: r.beschreibung ?? 0,
      von: p,
    },
    {
      feld: 'Termine: Spielstätte',
      pflicht: false,
      genutzt: 'Fokus, Heute, Woche',
      vorhanden: r.spielstaette ?? 0,
      von: t,
    },
    {
      feld: 'Termine: Ende',
      pflicht: false,
      genutzt: 'Zeitplan aus dem Spielplan',
      vorhanden: r.ende ?? 0,
      von: t,
    },
    {
      feld: 'Termine: Terminart',
      pflicht: false,
      genutzt: 'Hinweis am Termin',
      vorhanden: r.terminart ?? 0,
      von: t,
    },
    {
      feld: 'Termine: Kartenstatus',
      pflicht: false,
      genutzt: 'Heute, Einblendung',
      vorhanden: r.kartenstatus ?? 0,
      von: t,
    },
    {
      feld: 'Termine: Reihe',
      pflicht: false,
      genutzt: 'Fokus (über dem Titel)',
      vorhanden: r.reihe ?? 0,
      von: t,
    },
    {
      feld: 'Termine: Werbezeile',
      pflicht: false,
      genutzt: 'Fokus (Störer; sonst der Hinweis)',
      vorhanden: r.werbezeile ?? 0,
      von: t,
    },
    {
      feld: 'Termine: Preis',
      pflicht: false,
      genutzt: 'Monatsspielplan („€ 7 – 122“)',
      vorhanden: r.preis ?? 0,
      von: t,
    },
    {
      feld: 'Termine: Einführung',
      pflicht: false,
      genutzt: 'Monatsspielplan („Einführung 18:45“)',
      vorhanden: r.einfuehrung ?? 0,
      von: t,
    },
    {
      feld: 'Termine: Anzeigegruppen',
      pflicht: false,
      genutzt: 'welche Bildschirmgruppe den Termin zeigt',
      vorhanden: r.anzeigegruppen ?? 0,
      von: t,
    },
  ];
}

export interface ProduktionKurz {
  id: string;
  titel: string;
  untertitel: string | null;
}

export async function produktionenListe(c: PoolClient): Promise<ProduktionKurz[]> {
  const { rows } = await c.query<ProduktionKurz>(
    `SELECT id, titel, untertitel FROM spielplan_produktionen
      WHERE aktiv ORDER BY lower(titel), lower(coalesce(untertitel, ''))`,
  );
  return rows;
}

/** Productions for the template "Fokus" with their upcoming performances. */
export async function produktionenFuerVorlage(
  c: PoolClient,
): Promise<(ProduktionKurz & { termine: number })[]> {
  const { rows } = await c.query<ProduktionKurz & { termine: number }>(
    `SELECT p.id, p.titel, p.untertitel,
            (SELECT count(*)::int FROM spielplan_termine t
              WHERE t.produktion_id = p.id AND t.beginn > now()) AS termine
       FROM spielplan_produktionen p
      WHERE p.aktiv ORDER BY lower(p.titel), lower(coalesce(p.untertitel, ''))`,
  );
  return rows;
}

/** Divisions of the active productions (filter of the automatic selection). */
export async function sparten(c: PoolClient): Promise<string[]> {
  const { rows } = await c.query<{ name: string }>(
    `SELECT DISTINCT sparte AS name FROM spielplan_produktionen
      WHERE aktiv AND sparte IS NOT NULL ORDER BY 1`,
  );
  return rows.map((r) => r.name);
}

/** Venues of the upcoming performances (filter of the template "Heute"). */
export async function spielstaetten(c: PoolClient): Promise<string[]> {
  const { rows } = await c.query<{ name: string }>(
    `SELECT DISTINCT spielstaette AS name FROM spielplan_termine
      WHERE spielstaette IS NOT NULL AND beginn > now() ORDER BY 1`,
  );
  return rows.map((r) => r.name);
}

export interface ProduktionVoll {
  id: string;
  titel: string;
  untertitel: string | null;
  kategorie: string | null;
  sparte: string | null;
  beschreibung: string | null;
  pause: string | null;
  bild_url: string | null;
  bildnachweis: string | null;
  bild_alt: string | null;
  leitung: { rolle: string; namen: string[] }[];
  besetzung: { rolle: string; namen: string[] }[];
  geaendert_am: Date;
  termine: {
    auff_nr: string;
    beginn: Date;
    ende: Date | null;
    spielstaette: string | null;
    terminart: string | null;
    kartenstatus: string | null;
    anzeigegruppen: string[];
  }[];
}

export async function produktionVorschau(
  c: PoolClient,
  id: string,
): Promise<ProduktionVoll | null> {
  const { rows } = await c.query<Omit<ProduktionVoll, 'termine'>>(
    `SELECT id, titel, untertitel, kategorie, sparte, beschreibung, pause, bild_url, bildnachweis,
            bild_alt, leitung, besetzung, geaendert_am
       FROM spielplan_produktionen WHERE id = $1`,
    [id],
  );
  if (!rows[0]) return null;
  const termine = await c.query<ProduktionVoll['termine'][number]>(
    `SELECT auff_nr, beginn, ende, spielstaette, terminart, kartenstatus, anzeigegruppen
       FROM spielplan_termine WHERE produktion_id = $1 AND coalesce(ende, beginn) >= now()
      ORDER BY beginn LIMIT 10`,
    [id],
  );
  return { ...rows[0], termine: termine.rows };
}

export interface Anzeigegruppe {
  name: string;
  termine: number;
}

/** Display groups of the API with the number of upcoming performances. */
export async function anzeigegruppen(c: PoolClient): Promise<Anzeigegruppe[]> {
  const { rows } = await c.query<Anzeigegruppe>(
    `SELECT g AS name, count(*)::int AS termine
       FROM spielplan_termine, unnest(anzeigegruppen) AS g
      WHERE coalesce(ende, beginn) >= now()
      GROUP BY g ORDER BY lower(g)`,
  );
  return rows;
}

/** Asks the worker for a fetch now (spec 8.1, „Jetzt abrufen“). */
export async function abrufAnfordern(
  c: PoolClient,
  von: Handelnd,
  ip: string | null,
): Promise<void> {
  await c.query('SELECT spielplan_abruf_anfordern()');
  await writeAudit(c, {
    benutzer: von,
    bereichId: null,
    modul: 'verwaltung',
    aktion: 'spielplan_abruf',
    objekt: null,
    ergebnis: 'ok',
    details: {},
    ip,
  });
}

export class AnzeigegruppenFehler extends Error {}

/** Sets which display groups of the API a screen group shows (IT). */
export async function gruppeAnzeigegruppenSetzen(
  c: PoolClient,
  gruppeId: string,
  gruppen: readonly string[],
  von: Handelnd,
  ip: string | null,
): Promise<void> {
  const sauber = [...new Set(gruppen.map((g) => g.trim()).filter((g) => g !== ''))].sort();
  if (sauber.length > 30 || sauber.some((g) => g.length > 120)) {
    throw new AnzeigegruppenFehler('Zu viele oder zu lange Anzeigegruppen.');
  }
  const { rows } = await c.query<{ bereich_id: string; vorher: string[] }>(
    `UPDATE gruppen g SET anzeigegruppen = $2
       FROM (SELECT id, anzeigegruppen AS vorher FROM gruppen WHERE id = $1) alt
      WHERE g.id = alt.id
      RETURNING g.bereich_id, alt.vorher`,
    [gruppeId, sauber],
  );
  if (!rows[0]) throw new AnzeigegruppenFehler('Diese Gruppe gibt es nicht.');
  await writeAudit(c, {
    benutzer: von,
    bereichId: rows[0].bereich_id,
    modul: 'bildschirme',
    aktion: 'gruppe_anzeigegruppen',
    objekt: gruppeId,
    ergebnis: 'ok',
    details: { vorher: rows[0].vorher, nachher: sauber },
    ip,
  });
}
