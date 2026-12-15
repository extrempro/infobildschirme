// Areas managed by the IT (decision 12/2026): create, rename, functions per
// area, archive, delete while unused. Runs with full view (role Verwaltung); RLS allows
// writing only then. Audit entries carry no area, so an unused area can still be deleted.
import type { PoolClient } from 'pg';
import { z } from 'zod';
import { writeAudit } from './audit.ts';
import { FUNKTIONEN, type Funktion } from './auth/rights.ts';
import type { Handelnd } from './auth/einladungen.ts';

export class BereichFehler extends Error {}

export const FUNKTION_TEXT: Record<Funktion, { name: string; text: string; gruppe: string }> = {
  seiten: {
    name: 'Seiten',
    text: 'Raster mit Zonen für Medium, Text und Bausteine aus dem Spielplan.',
    gruppe: 'Inhalte',
  },
  wegweiser: {
    name: 'Wegweiser',
    text: 'Ebenen mit Symbolen, dauerhaft auf ausgewählten Bildschirmen.',
    gruppe: 'Inhalte',
  },
  hinweise: {
    name: 'Hinweise',
    text: 'Kurze Texte mit Symbol und Ablaufdatum, die das Personal selbst in freigegebene Playlists stellt.',
    gruppe: 'Inhalte',
  },
  kampagnen: {
    name: 'Kampagnen',
    text: 'Trailer zu Produktionen mit Assistent, in den Standard-Playlists.',
    gruppe: 'Inhalte',
  },
  fokus: {
    name: 'Produktion im Fokus',
    text: 'Tafel je Produktion mit Terminen.',
    gruppe: 'Spielplan',
  },
  auswahl: {
    name: 'Produktionen im Fokus (automatisch)',
    text: 'Auswahl nach der nächsten Vorstellung.',
    gruppe: 'Spielplan',
  },
  monat: {
    name: 'Monatsspielplan',
    text: 'Alle Vorstellungen bis Monatsende.',
    gruppe: 'Spielplan',
  },
  notfall: {
    name: 'Notfall',
    text: 'Knopf „Notfall“ für die IT und die Rolle „Notfall auslösen“: vollflächige Einblendung auf allen oder ausgewählten Bildschirmen.',
    gruppe: 'Sicherheit',
  },
};

export interface BereichZeile {
  id: string;
  kuerzel: string;
  name: string;
  beschreibung: string | null;
  funktionen: Funktion[];
  archiviert_am: Date | null;
  erstellt_am: Date;
  bildschirme: number;
  gruppen: number;
  /** IdP groups that give a role in the area. */
  anmeldung: { gruppe: string; rolle: string }[];
}

const SELECT = `
  SELECT b.id, b.kuerzel, b.name, b.beschreibung, b.funktionen, b.archiviert_am, b.erstellt_am,
         (SELECT count(*)::int FROM bildschirme s WHERE s.bereich_id = b.id AND s.ausgemustert_am IS NULL)
           AS bildschirme,
         (SELECT count(*)::int FROM gruppen g WHERE g.bereich_id = b.id) AS gruppen,
         coalesce((SELECT json_agg(json_build_object('gruppe', x.gruppe, 'rolle', x.rolle) ORDER BY x.rolle, x.gruppe)
                     FROM sso_gruppen x WHERE x.bereich_id = b.id), '[]') AS anmeldung
    FROM bereiche b`;

/** All areas, archived ones last. Needs full view. */
export async function listBereiche(c: PoolClient): Promise<BereichZeile[]> {
  const r = await c.query<BereichZeile>(
    `${SELECT} ORDER BY b.archiviert_am IS NOT NULL, b.erstellt_am, b.kuerzel`,
  );
  return r.rows;
}

export async function getBereich(c: PoolClient, id: string): Promise<BereichZeile | null> {
  const r = await c.query<BereichZeile>(`${SELECT} WHERE b.id = $1`, [id]);
  return r.rows[0] ?? null;
}

/** What currently runs of each function in the area (for the warning before switching off). */
export async function inBenutzung(
  c: PoolClient,
  id: string,
): Promise<Record<Funktion, { anzahl: number; text: string } | null>> {
  const zahl = async (sql: string) => (await c.query<{ n: number }>(sql, [id])).rows[0]!.n;
  const folien = (bedingung: string) =>
    zahl(
      `SELECT count(*)::int AS n FROM folien f
        WHERE f.bereich_id = $1 AND ${bedingung}
          AND EXISTS (SELECT 1 FROM playlist_folien pf WHERE pf.folie_id = f.id)`,
    );
  const seiten = await folien(`f.art = 'seite'`);
  const fokus = await folien(`f.art = 'vorlage' AND f.vorlage = 'fokus'`);
  const auswahl = await folien(`f.art = 'vorlage' AND f.vorlage = 'auswahl'`);
  const monat = await folien(`f.art = 'vorlage' AND f.vorlage = 'monat'`);
  const hinweise = await zahl(
    `SELECT count(*)::int AS n FROM hinweise WHERE bereich_id = $1 AND bis > now()`,
  );
  const wegweiser = await zahl(
    `SELECT count(*)::int AS n FROM bildschirme
      WHERE bereich_id = $1 AND wegweiser_id IS NOT NULL AND ausgemustert_am IS NULL`,
  );
  const notfall = await zahl(
    `SELECT count(*)::int AS n FROM notfaelle WHERE bereich_id = $1 AND beendet_am IS NULL`,
  );
  const kampagnen = await zahl(
    `SELECT count(*)::int AS n FROM kampagnen WHERE bereich_id = $1 AND status = 'veroeffentlicht'`,
  );
  const folienText = (n: number, was: string) =>
    n === 1 ? `1 ${was}-Folie steht in Playlists` : `${n} ${was}-Folien stehen in Playlists`;
  return {
    seiten: seiten ? { anzahl: seiten, text: folienText(seiten, 'Seiten') } : null,
    fokus: fokus ? { anzahl: fokus, text: folienText(fokus, 'Fokus') } : null,
    auswahl: auswahl ? { anzahl: auswahl, text: folienText(auswahl, 'Auswahl') } : null,
    monat: monat ? { anzahl: monat, text: folienText(monat, 'Monatsplan') } : null,
    notfall: notfall
      ? {
          anzahl: notfall,
          text: notfall === 1 ? 'Ein Notfall läuft gerade' : `${notfall} Notfälle laufen gerade`,
        }
      : null,
    hinweise: hinweise
      ? {
          anzahl: hinweise,
          text:
            hinweise === 1
              ? '1 Hinweis läuft oder ist geplant'
              : `${hinweise} Hinweise laufen oder sind geplant`,
        }
      : null,
    wegweiser: wegweiser
      ? {
          anzahl: wegweiser,
          text: `${wegweiser} ${wegweiser === 1 ? 'Bildschirm zeigt' : 'Bildschirme zeigen'} einen Wegweiser`,
        }
      : null,
    kampagnen: kampagnen
      ? {
          anzahl: kampagnen,
          text: `${kampagnen} ${kampagnen === 1 ? 'Kampagne ist' : 'Kampagnen sind'} veröffentlicht`,
        }
      : null,
  };
}

export const bereichSchema = z.object({
  name: z
    .string()
    .trim()
    .min(1, 'Gib einen Namen ein.')
    .max(80, 'Der Name darf höchstens 80 Zeichen haben.'),
  beschreibung: z
    .string()
    .trim()
    .max(200, 'Höchstens 200 Zeichen.')
    .transform((v) => (v === '' ? null : v)),
  funktionen: z.array(z.enum(FUNKTIONEN, 'Unbekannte Funktion.')),
});
export const kuerzelSchema = z
  .string()
  .trim()
  .regex(
    /^[a-z][a-z0-9-]{0,31}$/,
    'Kürzel: Kleinbuchstaben, Ziffern und Bindestrich, mit einem Buchstaben am Anfang, höchstens 32 Zeichen.',
  );

const sortiert = (f: readonly Funktion[]) => FUNKTIONEN.filter((x) => f.includes(x));

async function protokoll(
  c: PoolClient,
  aktion: string,
  objekt: string,
  von: Handelnd,
  ip: string | null,
  details?: Record<string, unknown>,
) {
  // without area: the entry must not keep an unused area from being deleted
  await writeAudit(c, {
    benutzer: von,
    bereichId: null,
    modul: 'verwaltung',
    aktion,
    objekt,
    ergebnis: 'ok',
    details,
    ip,
  });
}

export async function createBereich(
  c: PoolClient,
  eingabe: z.infer<typeof bereichSchema> & { kuerzel: string },
  von: Handelnd,
  ip: string | null,
): Promise<string> {
  const doppelt = await c.query<{ kuerzel: string; name: string }>(
    'SELECT kuerzel, name FROM bereiche WHERE kuerzel = $1 OR lower(name) = lower($2)',
    [eingabe.kuerzel, eingabe.name],
  );
  if (doppelt.rows.some((r) => r.kuerzel === eingabe.kuerzel)) {
    throw new BereichFehler(`Das Kürzel „${eingabe.kuerzel}“ gibt es schon.`);
  }
  if (doppelt.rows.length > 0)
    throw new BereichFehler(`Den Namen „${eingabe.name}“ gibt es schon.`);
  const r = await c.query<{ id: string }>(
    `INSERT INTO bereiche (kuerzel, name, beschreibung, funktionen) VALUES ($1, $2, $3, $4)
     RETURNING id`,
    [eingabe.kuerzel, eingabe.name, eingabe.beschreibung, sortiert(eingabe.funktionen)],
  );
  await protokoll(c, 'bereich_angelegt', eingabe.kuerzel, von, ip, {
    name: eingabe.name,
    funktionen: sortiert(eingabe.funktionen),
  });
  return r.rows[0]!.id;
}

export async function updateBereich(
  c: PoolClient,
  id: string,
  eingabe: z.infer<typeof bereichSchema>,
  von: Handelnd,
  ip: string | null,
): Promise<void> {
  const alt = await getBereich(c, id);
  if (!alt) throw new BereichFehler('Diesen Bereich gibt es nicht mehr.');
  const doppelt = await c.query(
    'SELECT 1 FROM bereiche WHERE lower(name) = lower($1) AND id <> $2',
    [eingabe.name, id],
  );
  if (doppelt.rowCount) throw new BereichFehler(`Den Namen „${eingabe.name}“ gibt es schon.`);
  const neu = sortiert(eingabe.funktionen);
  if (alt.funktionen.includes('notfall') && !neu.includes('notfall')) {
    const laeuft = await c.query(
      'SELECT 1 FROM notfaelle WHERE bereich_id = $1 AND beendet_am IS NULL',
      [id],
    );
    if (laeuft.rowCount) {
      throw new BereichFehler(
        'In diesem Bereich läuft ein Notfall. Beende ihn zuerst, dann kannst du den Notfall ausschalten.',
      );
    }
  }
  await c.query('UPDATE bereiche SET name = $2, beschreibung = $3, funktionen = $4 WHERE id = $1', [
    id,
    eingabe.name,
    eingabe.beschreibung,
    neu,
  ]);
  await protokoll(c, 'bereich_geaendert', alt.kuerzel, von, ip, {
    vorher: { name: alt.name, funktionen: alt.funktionen },
    nachher: { name: eingabe.name, funktionen: neu },
  });
}

/** Archives an area without screens: it disappears from rights and selection, data stays. */
export async function archivieren(
  c: PoolClient,
  id: string,
  von: Handelnd,
  ip: string | null,
): Promise<void> {
  const b = await getBereich(c, id);
  if (!b) throw new BereichFehler('Diesen Bereich gibt es nicht mehr.');
  if (b.bildschirme > 0) {
    throw new BereichFehler(
      `Im Bereich ${b.bildschirme === 1 ? 'ist noch 1 Bildschirm' : `sind noch ${b.bildschirme} Bildschirme`}. Ordne sie zuerst einer Gruppe eines anderen Bereichs zu.`,
    );
  }
  // its playlists no longer run as guests on other screens
  await c.query('DELETE FROM bildschirm_mitnutzung WHERE bereich_id = $1', [id]);
  await c.query('UPDATE bereiche SET archiviert_am = now() WHERE id = $1', [id]);
  await protokoll(c, 'bereich_archiviert', b.kuerzel, von, ip);
}

export async function reaktivieren(
  c: PoolClient,
  id: string,
  von: Handelnd,
  ip: string | null,
): Promise<void> {
  const b = await getBereich(c, id);
  if (!b) throw new BereichFehler('Diesen Bereich gibt es nicht mehr.');
  await c.query('UPDATE bereiche SET archiviert_am = NULL WHERE id = $1', [id]);
  await protokoll(c, 'bereich_reaktiviert', b.kuerzel, von, ip);
}

/**
 * Deletes an archived area that was never used (no contents, groups, entries in the log).
 * Its group mappings and roles go with it. Otherwise it stays archived.
 */
export async function loeschen(
  c: PoolClient,
  id: string,
  von: Handelnd,
  ip: string | null,
): Promise<void> {
  const b = await getBereich(c, id);
  if (!b) throw new BereichFehler('Diesen Bereich gibt es nicht mehr.');
  // two steps on purpose: only an archived area can be deleted
  if (!b.archiviert_am) throw new BereichFehler('Archiviere den Bereich zuerst.');
  await c.query('SAVEPOINT bereich_loeschen');
  try {
    await c.query('DELETE FROM sso_gruppen WHERE bereich_id = $1', [id]);
    await c.query('DELETE FROM rollen_zuweisungen WHERE bereich_id = $1', [id]);
    await c.query('DELETE FROM bereiche WHERE id = $1', [id]);
    await c.query('RELEASE SAVEPOINT bereich_loeschen');
  } catch (err) {
    await c.query('ROLLBACK TO SAVEPOINT bereich_loeschen');
    if ((err as { code?: string }).code === '23503') {
      throw new BereichFehler(
        'Der Bereich wurde schon benutzt (Inhalte, Gruppen oder Protokoll). Archiviere ihn stattdessen.',
      );
    }
    throw err;
  }
  await protokoll(c, 'bereich_geloescht', b.kuerzel, von, ip, { name: b.name });
}
