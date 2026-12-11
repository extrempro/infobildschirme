// Verwaltung › Datensicherung (spec 12.2): runs, settings, „Jetzt sichern“. Only the IT.
import type { PoolClient } from 'pg';
import { writeAudit } from '../audit.ts';
import type { Handelnd } from '../auth/einladungen.ts';
import {
  AUFBEWAHRUNG_MAX,
  AUFBEWAHRUNG_MIN,
  einstellungLesen,
  type SicherungsEinstellung,
} from './plan.ts';

export class SicherungsFehler extends Error {}

export interface LaufZeile {
  id: string;
  nummer: number;
  art: 'geplant' | 'hand' | 'kommando';
  status: 'angefordert' | 'laeuft' | 'ok' | 'fehler' | 'geloescht';
  umfang: 'voll' | 'inkrementell' | null;
  ordner: string | null;
  gestartet_am: Date | null;
  beendet_am: Date | null;
  groesse_db: string | null;
  dateien_anzahl: number | null;
  groesse_dateien: string | null;
  ausser_haus: boolean;
  meldung: string | null;
  erstellt_am: Date;
}

export async function laeufe(c: PoolClient, limit = 40): Promise<LaufZeile[]> {
  const r = await c.query<LaufZeile>(
    `SELECT id, nummer, art, status, umfang, ordner, gestartet_am, beendet_am,
            groesse_db::text AS groesse_db, dateien_anzahl, groesse_dateien::text AS groesse_dateien,
            ausser_haus, meldung, erstellt_am
       FROM sicherungen ORDER BY nummer DESC LIMIT $1`,
    [limit],
  );
  return r.rows;
}

export async function einstellung(c: PoolClient): Promise<SicherungsEinstellung> {
  const r = await c.query<{ wert: unknown }>(
    "SELECT wert FROM einstellungen WHERE schluessel = 'sicherung'",
  );
  return einstellungLesen(r.rows[0]?.wert);
}

/** What the worker reported at its start; null = never (worker older or not running). */
export async function workerStand(
  c: PoolClient,
): Promise<{ eingerichtet: boolean; ausserHaus: boolean; seit: Date } | null> {
  const r = await c.query<{
    wert: { eingerichtet?: boolean; ausser_haus?: boolean };
    geaendert_am: Date;
  }>("SELECT wert, geaendert_am FROM einstellungen WHERE schluessel = 'sicherung.worker'");
  const z = r.rows[0];
  return z
    ? {
        eingerichtet: z.wert.eingerichtet === true,
        ausserHaus: z.wert.ausser_haus === true,
        seit: z.geaendert_am,
      }
    : null;
}

/**
 * A date of a check: a real day, not after today in Europe/Berlin. Compared as local dates;
 * before, the day itself counted as the future until noon UTC.
 */
export function datumErlaubt(d: string, jetzt: Date): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(d) || Number.isNaN(Date.parse(d))) return false;
  const heute = new Intl.DateTimeFormat('sv-SE', { timeZone: 'Europe/Berlin' }).format(jetzt);
  return d <= heute;
}

export async function einstellungSpeichern(
  c: PoolClient,
  teil: Partial<SicherungsEinstellung>,
  von: Handelnd,
  ip: string | null,
): Promise<void> {
  const neu = { ...(await einstellung(c)), ...teil };
  if (!/^([01]\d|2[0-3]):[0-5]\d$/.test(neu.uhrzeit)) {
    throw new SicherungsFehler('Gib die Uhrzeit als HH:MM an.');
  }
  if (
    !Number.isInteger(neu.aufbewahrung) ||
    neu.aufbewahrung < AUFBEWAHRUNG_MIN ||
    neu.aufbewahrung > AUFBEWAHRUNG_MAX
  ) {
    throw new SicherungsFehler(
      `Die Aufbewahrung muss zwischen ${AUFBEWAHRUNG_MIN} und ${AUFBEWAHRUNG_MAX} Läufen liegen.`,
    );
  }
  for (const d of [neu.restoreTestAm, neu.caAblageAm]) {
    if (d !== null && !datumErlaubt(d, new Date())) {
      throw new SicherungsFehler('Das Datum darf nicht in der Zukunft liegen.');
    }
  }
  await c.query(
    `INSERT INTO einstellungen (schluessel, wert, geaendert_am, geaendert_von)
     VALUES ('sicherung', $1, now(), $2)
     ON CONFLICT (schluessel) DO UPDATE
       SET wert = EXCLUDED.wert, geaendert_am = now(), geaendert_von = EXCLUDED.geaendert_von`,
    [JSON.stringify(neu), von.id],
  );
  await writeAudit(c, {
    benutzer: von,
    modul: 'sicherung',
    aktion: 'einstellung',
    ergebnis: 'ok',
    details: teil,
    ip,
  });
}

/** „Jetzt sichern“: the worker starts the run within a minute. */
export async function anfordern(c: PoolClient, von: Handelnd, ip: string | null): Promise<void> {
  try {
    await c.query('SAVEPOINT anfordern');
    await c.query(
      "INSERT INTO sicherungen (art, status, angefordert_von) VALUES ('hand', 'angefordert', $1)",
      [von.id],
    );
  } catch (err) {
    if ((err as { code?: string }).code === '23505') {
      await c.query('ROLLBACK TO SAVEPOINT anfordern');
      throw new SicherungsFehler('Es läuft schon eine Sicherung oder sie ist angefordert.');
    }
    throw err;
  }
  await writeAudit(c, {
    benutzer: von,
    modul: 'sicherung',
    aktion: 'angefordert',
    ergebnis: 'ok',
    ip,
  });
}
