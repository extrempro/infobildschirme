// Verwaltung › Updates (spec 6.6, step 5): uploads and their check, releases in rings and
// the state per screen. Only for the right "verwaltung"; the routes check it.
import type { PoolClient } from 'pg';
import { writeAudit } from '../audit.ts';
import { RINGE, versionVergleich, zielFuer, type Freigabe, type Ring } from './verteilen.ts';

type Handelnd = { id: string; anzeigename: string };

export class UpdateFehler extends Error {}

/** A ring was released less than this long ago: warn before the next ring (spec 6.6). */
export const RING_WARTEZEIT_STUNDEN = 24;

export const RING_TEXT: Record<Ring, string> = {
  0: 'Ring 0 (Staging)',
  1: 'Ring 1 (Pilot)',
  2: 'Ring 2 (alle)',
};

export interface PruefungZeile {
  id: string;
  dateiname: string;
  groesse: string;
  sha256: string;
  status: 'pruefen' | 'ok' | 'fehler';
  meldung: string | null;
  version: string | null;
  erstellt_von_name: string | null;
  erstellt_am: Date;
}

export interface UpdateZeile {
  version: string;
  ring: Ring | null;
  freigegeben_am: Date | null;
  erstellt_am: Date;
  /** SHA-256 of the uploaded package, if it came through the admin UI. */
  paket_sha256: string | null;
  /** Warning per ring the update could be released to next (empty = none). */
  warnungen: Partial<Record<Ring, string>>;
  staende: Record<string, number>;
}

export interface BildschirmStand {
  id: string;
  kuerzel: string;
  name: string;
  ring: Ring;
  player_version: string | null;
  ziel: string | null;
  update_version: string | null;
  zustand: string | null;
  meldung: string | null;
}

export interface UpdatesSeite {
  pruefungen: PruefungZeile[];
  updates: UpdateZeile[];
  bildschirme: BildschirmStand[];
}

/** Agent version from „infobildschirme-agent/0.12.0“. */
export function agentVersion(v: string | null): string | null {
  return v ? v.replace(/^infobildschirme-agent\//, '') : null;
}

/**
 * Warning before releasing `version` to `ring`: a ring skipped, the previous ring released
 * only recently, or a screen of an earlier ring that failed or went back.
 */
export function freigabeWarnung(
  u: { version: string; ring: Ring | null; freigegeben_am: Date | null },
  ring: Ring,
  bildschirme: readonly BildschirmStand[],
  jetzt = new Date(),
): string | undefined {
  if (ring === 0 || (u.ring !== null && u.ring >= ring)) return undefined;
  const vorher = (ring - 1) as Ring;
  if (u.ring === null || u.ring < vorher) {
    return `${RING_TEXT[vorher]} hat diese Version noch nicht bekommen.`;
  }
  const probleme = bildschirme.filter(
    (b) =>
      b.ring < ring &&
      b.update_version === u.version &&
      (b.zustand === 'fehler' || b.zustand === 'zurueckgesetzt'),
  );
  if (probleme.length > 0) {
    return `Im vorigen Ring meldet ${probleme.map((b) => b.kuerzel).join(', ')} einen Fehler oder ein Zurücksetzen.`;
  }
  if (u.freigegeben_am) {
    const stunden = (jetzt.getTime() - u.freigegeben_am.getTime()) / 3_600_000;
    if (stunden < RING_WARTEZEIT_STUNDEN) {
      return `${RING_TEXT[vorher]} läuft erst seit ${Math.max(0, Math.floor(stunden))} Stunden mit dieser Version (empfohlen: ${RING_WARTEZEIT_STUNDEN}).`;
    }
  }
  return undefined;
}

export async function updatesSeite(c: PoolClient, jetzt = new Date()): Promise<UpdatesSeite> {
  const pruefungen = await c.query<PruefungZeile>(
    `SELECT id, dateiname, groesse::text, sha256, status, meldung, version, erstellt_von_name,
            erstellt_am
       FROM update_pruefungen ORDER BY erstellt_am DESC LIMIT 10`,
  );
  const updates = await c.query<{
    version: string;
    ring: Ring | null;
    freigegeben_am: Date | null;
    erstellt_am: Date;
    paket_sha256: string | null;
  }>(
    `SELECT u.version, u.ring, u.freigegeben_am, u.erstellt_am,
            (SELECT p.sha256 FROM update_pruefungen p
              WHERE p.version = u.version AND p.status = 'ok'
              ORDER BY p.erstellt_am DESC LIMIT 1) AS paket_sha256
       FROM image_updates u`,
  );
  const zeilen = await c.query<Omit<BildschirmStand, 'ziel'>>(
    `SELECT b.id, 'S-' || lpad(b.nummer::text, 2, '0') AS kuerzel, b.name, b.update_ring AS ring,
            p.version AS player_version, s.version AS update_version, s.zustand, s.meldung
       FROM bildschirme b
       LEFT JOIN player p ON p.bildschirm_id = b.id AND p.gesperrt_am IS NULL AND p.ersetzt_am IS NULL
       LEFT JOIN player_update_stand s ON s.player_id = p.id
      WHERE b.ausgemustert_am IS NULL
      ORDER BY b.nummer`,
  );
  const freigaben = updates.rows
    .filter((u) => u.ring !== null)
    .map((u) => ({ version: u.version, ring: u.ring }) as Freigabe);
  const bildschirme: BildschirmStand[] = zeilen.rows.map((b) => ({
    ...b,
    player_version: agentVersion(b.player_version),
    ziel: zielFuer(freigaben, b.ring)?.version ?? null,
  }));
  return {
    pruefungen: pruefungen.rows,
    updates: updates.rows
      .sort((a, b) => versionVergleich(b.version, a.version))
      .map((u) => {
        const warnungen: Partial<Record<Ring, string>> = {};
        for (const r of RINGE) {
          const w = freigabeWarnung(u, r, bildschirme, jetzt);
          if (w) warnungen[r] = w;
        }
        const staende: Record<string, number> = {};
        for (const b of bildschirme) {
          const z =
            b.player_version === u.version
              ? 'aktuell'
              : b.update_version === u.version
                ? b.zustand
                : null;
          if (z) staende[z] = (staende[z] ?? 0) + 1;
        }
        return { ...u, warnungen, staende };
      }),
    bildschirme,
  };
}

export async function pruefungAnlegen(
  c: PoolClient,
  p: { datei: string; dateiname: string; groesse: number; sha256: string },
  von: Handelnd,
  ip: string | null,
): Promise<void> {
  await c.query(
    `INSERT INTO update_pruefungen (datei, dateiname, groesse, sha256, erstellt_von, erstellt_von_name)
     VALUES ($1, $2, $3, $4, $5, $6)`,
    [p.datei, p.dateiname, p.groesse, p.sha256, von.id, von.anzeigename],
  );
  await writeAudit(c, {
    benutzer: von,
    modul: 'updates',
    aktion: 'hochgeladen',
    objekt: p.dateiname,
    ergebnis: 'ok',
    details: { sha256: p.sha256, groesse: p.groesse },
    ip,
  });
}

/** Releases up to `ring` or withdraws (null). */
export async function freigabeSetzen(
  c: PoolClient,
  version: string,
  ring: Ring | null,
  von: Handelnd,
  ip: string | null,
): Promise<void> {
  const r = await c.query<{ ring: Ring | null }>(
    `UPDATE image_updates u SET ring = $2,
            freigegeben_am = CASE WHEN $2::smallint IS NULL THEN NULL ELSE now() END
       FROM (SELECT ring FROM image_updates WHERE version = $1) alt
      WHERE u.version = $1
      RETURNING alt.ring`,
    [version, ring],
  );
  if (r.rowCount === 0) throw new UpdateFehler('Dieses Update gibt es nicht mehr.');
  await writeAudit(c, {
    benutzer: von,
    modul: 'updates',
    aktion: ring === null ? 'zurueckgezogen' : 'freigegeben',
    objekt: version,
    ergebnis: 'ok',
    details: { vorher: r.rows[0]!.ring, nachher: ring },
    ip,
  });
}

export async function updateRingSetzen(
  c: PoolClient,
  bildschirmId: string,
  ring: Ring,
  von: Handelnd,
  ip: string | null,
): Promise<void> {
  const r = await c.query<{ bereich_id: string; name: string; alt: number }>(
    `UPDATE bildschirme b SET update_ring = $2
       FROM (SELECT update_ring FROM bildschirme WHERE id = $1) alt
      WHERE b.id = $1 AND b.ausgemustert_am IS NULL
      RETURNING b.bereich_id, b.name, alt.update_ring AS alt`,
    [bildschirmId, ring],
  );
  const b = r.rows[0];
  if (!b) throw new UpdateFehler('Diesen Bildschirm gibt es nicht mehr.');
  await writeAudit(c, {
    benutzer: von,
    bereichId: b.bereich_id,
    modul: 'updates',
    aktion: 'ring_gesetzt',
    objekt: bildschirmId,
    ergebnis: 'ok',
    details: { bildschirm: b.name, vorher: b.alt, nachher: ring },
    ip,
  });
}
