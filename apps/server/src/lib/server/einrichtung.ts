// Setup checklist on the overview (IT, 0.131.0): the steps of „Einstieg 2“ with a tick the app
// sets itself. Things outside the app (secrets, .env, identity provider) stay in
// deploy/README.md; the list only shows whether they arrived.

import { writeAudit } from './audit.ts';

/** Setting: { ausgeblendet: boolean, uebersprungen: step ids } – the same for the whole IT. */
export const SCHLUESSEL = 'einrichtung';

export interface EinrichtungsSchritt {
  id: string;
  titel: string;
  /** What the step is about, or where to do it when it is outside the app. */
  text: string;
  erledigt: boolean;
  /** Skipped on purpose (e.g. no programme API): counts as done, shows as „Übersprungen“. */
  uebersprungen: boolean;
  /** Page of the step; null when it is done outside the app. */
  href: string | null;
  knopf: string | null;
}

export interface Einrichtung {
  schritte: EinrichtungsSchritt[];
  /** Done or skipped. */
  erledigt: number;
  /** All steps done or skipped. */
  fertig: boolean;
  ausgeblendet: boolean;
}

export interface EinrichtungsStand {
  oidc: boolean;
  ca: boolean;
  sso: boolean;
  logo: boolean;
  spielplan: boolean;
  notfallTexte: boolean;
  standorte: boolean;
  gruppen: boolean;
  player: boolean;
  ring0: boolean;
  sicherung: boolean;
  ausgeblendet: boolean;
  uebersprungen: readonly string[];
}

/** The steps in the order of „Einstieg 2“. */
export function einrichtungAus(s: EinrichtungsStand): Einrichtung {
  const roh: Omit<EinrichtungsSchritt, 'uebersprungen'>[] = [
    {
      id: 'anmeldung',
      titel: 'Anmeldung über den Identity Provider',
      text: 'OIDC in deploy/.env und das Client-Secret – siehe deploy/README.md, „Anmeldung einrichten“.',
      erledigt: s.oidc,
      href: null,
      knopf: null,
    },
    {
      id: 'zertifikate',
      titel: 'Eigene CA',
      text: 'Ohne Zwischen-CA ist Koppeln aus – siehe deploy/README.md, „Eigene CA und Zertifikate“.',
      erledigt: s.ca,
      href: null,
      knopf: null,
    },
    {
      id: 'sso',
      titel: 'SSO-Gruppen zuordnen',
      text: 'Gruppen des Identity Providers einer Rolle und einem Bereich zuordnen.',
      erledigt: s.sso,
      href: '/verwaltung/gruppen',
      knopf: 'SSO-Gruppen öffnen',
    },
    {
      id: 'darstellung',
      titel: 'Logo und Farben',
      text: 'Das Logo erscheint im Rückfall und auf den Vorlagen.',
      erledigt: s.logo,
      href: '/verwaltung/darstellung',
      knopf: 'Darstellung öffnen',
    },
    {
      id: 'spielplan',
      titel: 'Spielplan-API',
      text: 'Ein erfolgreicher Abruf füllt die Vorlagen aus dem Spielplan.',
      erledigt: s.spielplan,
      href: '/verwaltung/datenquelle',
      knopf: 'Datenquelle öffnen',
    },
    {
      id: 'notfall',
      titel: 'Notfall-Texte vorbereiten',
      text: 'Fertige Texte sparen im Ernstfall Zeit.',
      erledigt: s.notfallTexte,
      href: '/verwaltung/notfall-texte',
      knopf: 'Notfall-Texte öffnen',
    },
    {
      id: 'standorte',
      titel: 'Standorte anlegen',
      text: 'Räumliche Ordnung und Grundlage der Rolle „Bildschirme pflegen“.',
      erledigt: s.standorte,
      href: '/verwaltung/standorte',
      knopf: 'Standorte öffnen',
    },
    {
      id: 'gruppen',
      titel: 'Bildschirmgruppen anlegen',
      text: 'Bildschirme mit gleichem Programm; die Redaktion plant für sie.',
      erledigt: s.gruppen,
      href: '/bildschirme/gruppen',
      knopf: 'Bildschirmgruppen öffnen',
    },
    {
      id: 'player',
      titel: 'Ersten Bildschirm koppeln',
      text: 'Player mit dem Installations-Stick aufsetzen und den Code vom Display eingeben.',
      erledigt: s.player,
      href: '/bildschirme/koppeln',
      knopf: 'Koppeln öffnen',
    },
    {
      id: 'ring0',
      titel: 'Bildschirm für Ring 0',
      text: 'Ein Bildschirm bekommt Updates zuerst und prüft sie für alle.',
      erledigt: s.ring0,
      href: '/verwaltung/updates',
      knopf: 'Updates öffnen',
    },
    {
      id: 'sicherung',
      titel: 'Datensicherung',
      text: 'Eine erste erfolgreiche Sicherung, am besten mit Kopie außer Haus.',
      erledigt: s.sicherung,
      href: '/verwaltung/datensicherung',
      knopf: 'Datensicherung öffnen',
    },
  ];
  const schritte = roh.map((x) => ({
    ...x,
    uebersprungen: !x.erledigt && s.uebersprungen.includes(x.id),
  }));
  const erledigt = schritte.filter((x) => x.erledigt || x.uebersprungen).length;
  return {
    schritte,
    erledigt,
    fertig: erledigt === schritte.length,
    ausgeblendet: s.ausgeblendet,
  };
}

interface Abfrage {
  query<R>(sql: string, werte?: unknown[]): Promise<{ rows: R[] }>;
}

/** Reads the state of every step in one query (IT context: sees all areas). */
export const SCHRITTE = [
  'anmeldung',
  'zertifikate',
  'sso',
  'darstellung',
  'spielplan',
  'notfall',
  'standorte',
  'gruppen',
  'player',
  'ring0',
  'sicherung',
] as const;

interface Wahl {
  ausgeblendet: boolean;
  uebersprungen: string[];
}

function wahlLesen(wert: unknown): Wahl {
  const w = (wert && typeof wert === 'object' ? wert : {}) as Record<string, unknown>;
  return {
    ausgeblendet: w.ausgeblendet === true,
    uebersprungen: Array.isArray(w.uebersprungen)
      ? w.uebersprungen.filter((x): x is string => (SCHRITTE as readonly unknown[]).includes(x))
      : [],
  };
}

export async function einrichtungLaden(
  c: Abfrage,
  konfig: { oidc: boolean; ca: boolean },
): Promise<Einrichtung> {
  const r = await c.query<
    Omit<EinrichtungsStand, 'oidc' | 'ca' | 'ausgeblendet' | 'uebersprungen'> & { wahl: unknown }
  >(
    `SELECT EXISTS (SELECT 1 FROM sso_gruppen) AS sso,
            EXISTS (SELECT 1 FROM einstellungen WHERE schluessel = 'darstellung'
                      AND jsonb_typeof(wert -> 'logo') = 'object') AS logo,
            EXISTS (SELECT 1 FROM api_abrufe WHERE ergebnis = 'ok') AS spielplan,
            EXISTS (SELECT 1 FROM notfall_texte) AS "notfallTexte",
            EXISTS (SELECT 1 FROM standorte) AS standorte,
            EXISTS (SELECT 1 FROM gruppen) AS gruppen,
            EXISTS (SELECT 1 FROM bildschirme WHERE ausgemustert_am IS NULL) AS player,
            EXISTS (SELECT 1 FROM bildschirme WHERE ausgemustert_am IS NULL AND update_ring = 0)
              AS ring0,
            EXISTS (SELECT 1 FROM sicherungen WHERE status IN ('ok', 'geloescht')) AS sicherung,
            (SELECT wert FROM einstellungen WHERE schluessel = $1) AS wahl`,
    [SCHLUESSEL],
  );
  const { wahl, ...stand } = r.rows[0]!;
  return einrichtungAus({ ...konfig, ...stand, ...wahlLesen(wahl) });
}

export type EinrichtungsAenderung =
  | { art: 'ausblenden' }
  | { art: 'einblenden' }
  | { art: 'ueberspringen'; schritt: (typeof SCHRITTE)[number] }
  | { art: 'zuruecknehmen'; schritt: (typeof SCHRITTE)[number] };

/** Hides or shows the checklist, skips a step or takes the skip back (for the whole IT, logged). */
export async function einrichtungAendern(
  c: Abfrage,
  aenderung: EinrichtungsAenderung,
  von: { id: string; anzeigename: string },
  ip: string | null,
): Promise<void> {
  const alt = wahlLesen(
    (
      await c.query<{ wert: unknown }>('SELECT wert FROM einstellungen WHERE schluessel = $1', [
        SCHLUESSEL,
      ])
    ).rows[0]?.wert,
  );
  const neu: Wahl = { ...alt, uebersprungen: [...alt.uebersprungen] };
  if (aenderung.art === 'ausblenden') neu.ausgeblendet = true;
  else if (aenderung.art === 'einblenden') neu.ausgeblendet = false;
  else if (aenderung.art === 'ueberspringen') {
    if (!neu.uebersprungen.includes(aenderung.schritt)) neu.uebersprungen.push(aenderung.schritt);
  } else neu.uebersprungen = neu.uebersprungen.filter((x) => x !== aenderung.schritt);
  await c.query(
    `INSERT INTO einstellungen (schluessel, wert, geaendert_am, geaendert_von)
     VALUES ($1, $2, now(), $3)
     ON CONFLICT (schluessel) DO UPDATE
       SET wert = EXCLUDED.wert, geaendert_am = now(), geaendert_von = EXCLUDED.geaendert_von`,
    [SCHLUESSEL, JSON.stringify(neu), von.id],
  );
  await writeAudit(c, {
    benutzer: von,
    modul: 'einrichtung',
    aktion: aenderung.art,
    objekt: 'schritt' in aenderung ? aenderung.schritt : null,
    ergebnis: 'ok',
    ip,
  });
}
