// Locations („Standorte“, overhaul 0.91.0): where screens hang. Overview with the state of
// their screens, groups and who may look after them; detail with renaming, moving screens to
// another location and deleting an empty one. Only the IT (right „Verwaltung“).
import type { PoolClient } from 'pg';
import { z } from 'zod';
import { writeAudit } from './audit.ts';
import type { Handelnd } from './auth/einladungen.ts';
import { BildschirmFehler, kuerzel as bildschirmKuerzel, listBildschirme } from './bildschirme.ts';
import { bildschirmStatus, type Status } from './bildschirm-status.ts';

export interface StandortUebersicht {
  id: string;
  kuerzel: string;
  name: string;
  bildschirme: number;
  /** Screens per state (online, warning, offline/never connected/locked). */
  zustaende: { online: number; warnung: number; aus: number };
  gruppen: string[];
  /** People and SSO groups with the role „Bildschirme pflegen“ here. */
  pflege: number;
}

const zaehlen = (s: Status) =>
  s === 'online' ? 'online' : s === 'warnung' ? 'warnung' : ('aus' as const);

export async function standorteUebersicht(
  c: PoolClient,
  jetzt = Date.now(),
): Promise<StandortUebersicht[]> {
  const s = await c.query<{ id: string; kuerzel: string; name: string; pflege: number }>(
    `SELECT s.id, s.kuerzel, s.name,
            ((SELECT count(*) FROM rollen_zuweisungen r WHERE r.standort_id = s.id) +
             (SELECT count(*) FROM sso_gruppen g WHERE g.standort_id = s.id))::int AS pflege
       FROM standorte s ORDER BY lower(s.name)`,
  );
  const bildschirme = await listBildschirme(c);
  return s.rows.map((x) => {
    const hier = bildschirme.filter((b) => b.standort_id === x.id);
    const zustaende = { online: 0, warnung: 0, aus: 0 };
    for (const b of hier) {
      const st = bildschirmStatus(
        { letzterHeartbeat: b.letzter_heartbeat, messwerte: b.messwerte, gesperrt: b.gesperrt },
        jetzt,
      ).status;
      zustaende[zaehlen(st)] += 1;
    }
    const gruppen = [...new Set(hier.flatMap((b) => (b.gruppe ? [b.gruppe] : [])))].sort((a, b) =>
      a.localeCompare(b, 'de'),
    );
    return { ...x, bildschirme: hier.length, zustaende, gruppen };
  });
}

export interface StandortDetail {
  id: string;
  kuerzel: string;
  name: string;
  /** Screens grouped by group (with its area), each with state. */
  gruppen: {
    name: string;
    bereich: string;
    bildschirme: {
      id: string;
      kuerzel: string;
      name: string;
      ausrichtung: 'quer' | 'hoch';
      status: Status;
    }[];
  }[];
  anzahl: number;
  pflege: { art: 'benutzer' | 'sso'; id: string; name: string }[];
  /** Why it cannot be deleted; null = it can. */
  loeschenGesperrt: string | null;
}

export async function standortDetail(
  c: PoolClient,
  id: string,
  jetzt = Date.now(),
): Promise<StandortDetail | null> {
  const s = await c.query<{ id: string; kuerzel: string; name: string }>(
    'SELECT id, kuerzel, name FROM standorte WHERE id = $1',
    [id],
  );
  const st = s.rows[0];
  if (!st) return null;
  const bereiche = new Map(
    (await c.query<{ id: string; name: string }>('SELECT id, name FROM bereiche')).rows.map((b) => [
      b.id,
      b.name,
    ]),
  );
  const hier = (await listBildschirme(c)).filter((b) => b.standort_id === id);
  const gruppen = new Map<string, StandortDetail['gruppen'][number]>();
  for (const b of hier) {
    const key = `${b.gruppe ?? ''}|${b.bereich_id}`;
    if (!gruppen.has(key)) {
      gruppen.set(key, {
        name: b.gruppe ?? 'Ohne Gruppe',
        bereich: bereiche.get(b.bereich_id) ?? '',
        bildschirme: [],
      });
    }
    gruppen.get(key)!.bildschirme.push({
      id: b.id,
      kuerzel: bildschirmKuerzel(b.nummer),
      name: b.name,
      ausrichtung: b.ausrichtung,
      status: bildschirmStatus(
        { letzterHeartbeat: b.letzter_heartbeat, messwerte: b.messwerte, gesperrt: b.gesperrt },
        jetzt,
      ).status,
    });
  }
  const pflege = await c.query<{ art: 'benutzer' | 'sso'; id: string; name: string }>(
    `SELECT 'benutzer' AS art, u.id, u.anzeigename AS name
       FROM rollen_zuweisungen r JOIN benutzer u ON u.id = r.benutzer_id
      WHERE r.standort_id = $1 AND r.rolle = 'bildschirme_pflegen'
     UNION ALL
     SELECT 'sso' AS art, g.id, g.gruppe AS name FROM sso_gruppen g
      WHERE g.standort_id = $1 AND g.rolle = 'bildschirme_pflegen'
     ORDER BY 1, 3`,
    [id],
  );
  const loeschenGesperrt =
    hier.length > 0
      ? 'Geht erst, wenn keine Bildschirme mehr hier sind. Verschiebe sie über die Auswahl.'
      : pflege.rows.length > 0
        ? 'Geht erst, wenn niemand mehr die Rolle „Bildschirme pflegen“ für diesen Standort hat.'
        : null;
  return {
    ...st,
    gruppen: [...gruppen.values()].sort((a, b) => a.name.localeCompare(b.name, 'de')),
    anzahl: hier.length,
    pflege: pflege.rows,
    loeschenGesperrt,
  };
}

/** Name and short code; the code must stay unique. */
export async function updateStandort(
  c: PoolClient,
  id: string,
  e: { kuerzel: string; name: string },
  von: Handelnd,
  ip: string | null,
): Promise<void> {
  const alt = await c.query<{ kuerzel: string; name: string }>(
    'SELECT kuerzel, name FROM standorte WHERE id = $1',
    [id],
  );
  if (!alt.rows[0]) throw new BildschirmFehler('Diesen Standort gibt es nicht mehr.');
  try {
    await c.query('SAVEPOINT standort_aendern');
    await c.query('UPDATE standorte SET kuerzel = $2, name = $3 WHERE id = $1', [
      id,
      e.kuerzel,
      e.name,
    ]);
  } catch (err) {
    if ((err as { code?: string }).code === '23505') {
      await c.query('ROLLBACK TO SAVEPOINT standort_aendern');
      throw new BildschirmFehler('Dieses Kürzel ist schon vergeben.');
    }
    throw err;
  }
  await writeAudit(c, {
    benutzer: von,
    modul: 'verwaltung',
    aktion: 'standort_geaendert',
    objekt: id,
    ergebnis: 'ok',
    details: { vorher: alt.rows[0], nachher: e },
    ip,
  });
}

/** Moves screens to another location (care rights and emergency targets follow it). */
export async function bildschirmeVerschieben(
  c: PoolClient,
  vonStandort: string,
  bildschirme: readonly string[],
  ziel: string,
  von: Handelnd,
  ip: string | null,
): Promise<number> {
  if (ziel === vonStandort) throw new BildschirmFehler('Wähle einen anderen Standort.');
  const z = await c.query<{ name: string }>('SELECT name FROM standorte WHERE id = $1', [ziel]);
  if (!z.rows[0]) throw new BildschirmFehler('Diesen Standort gibt es nicht mehr.');
  const r = await c.query<{ id: string }>(
    `UPDATE bildschirme SET standort_id = $3
      WHERE standort_id = $1 AND id = ANY ($2::uuid[]) AND ausgemustert_am IS NULL RETURNING id`,
    [vonStandort, bildschirme, ziel],
  );
  if (r.rowCount !== bildschirme.length) {
    throw new BildschirmFehler('Einige Bildschirme sind nicht mehr an diesem Standort. Lade neu.');
  }
  await writeAudit(c, {
    benutzer: von,
    modul: 'verwaltung',
    aktion: 'bildschirme_verschoben',
    objekt: vonStandort,
    ergebnis: 'ok',
    details: { nach: ziel, anzahl: r.rowCount },
    ip,
  });
  return r.rowCount ?? 0;
}

/** Form check of name and short code (new and edit). */
export const standortSchema = z.object({
  kuerzel: z
    .string()
    .trim()
    .toLowerCase()
    .regex(
      /^[a-z0-9][a-z0-9-]{0,31}$/,
      'Kürzel: Kleinbuchstaben, Ziffern und Bindestrich, höchstens 32 Zeichen.',
    ),
  name: z.string().trim().min(1, 'Gib einen Namen ein.').max(80, 'Der Name ist zu lang.'),
});

/** Short code from a name: „Standort A“ → „standort-a“. */
export function kuerzelAusName(name: string): string {
  return name
    .toLowerCase()
    .replace(/ä/g, 'ae')
    .replace(/ö/g, 'oe')
    .replace(/ü/g, 'ue')
    .replace(/ß/g, 'ss')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 32)
    .replace(/-+$/, '');
}
