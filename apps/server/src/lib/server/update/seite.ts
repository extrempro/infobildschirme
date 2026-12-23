// Verwaltung › Updates (spec 6.6, step 5): uploads and their check, releases in rings and
// the state per screen. Only for the right "verwaltung"; the routes check it.
import type { PoolClient } from 'pg';
import { writeAudit } from '../audit.ts';
import { sendBefehl } from '../bildschirme.ts';
import { imageVersion } from '../../diagnose.ts';
import type { SecureBootZertifikat } from './paket.ts';
import type { Art } from './agent-paket.ts';
import {
  agentStand,
  agentVersion,
  imageStand,
  systemVersion,
  type Meldung,
  type UpdateStand,
} from './stand.ts';
import {
  agentZielFuer,
  RINGE,
  versionVergleich,
  zielFuer,
  type Freigabe,
  type Ring,
} from './verteilen.ts';

export { agentVersion };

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
  art: Art;
  version: string;
  ring: Ring | null;
  freigegeben_am: Date | null;
  erstellt_am: Date;
  /** Build time of an image; null = agent package or built before 0.139.0. */
  gebaut_am: Date | null;
  /** SHA-256 of the uploaded package, if it came through the admin UI. */
  paket_sha256: string | null;
  /** Warning per ring the update could be released to next (empty = none). */
  warnungen: Partial<Record<Ring, string>>;
  staende: Record<string, number>;
  /** May be deleted: not released, on no screen running, loading or installing. */
  loeschbar: boolean;
  /** Secure Boot certificate from the package (0.126.0); null = none or built before. */
  secure_boot: SecureBootZertifikat | null;
  /** Next older version with a certificate, if that certificate is another one. */
  secure_boot_anders_als: string | null;
  /** Waits for its first release: offered on top of the page (0.137.0). */
  neu: boolean;
}

/**
 * Whether a package is offered for its first release: never released, on no screen, and newer
 * than what is released. A withdrawn version is not offered again: it was withdrawn for a
 * reason; releasing it stays possible under „Freigabe ändern“.
 */
export function wartetAufFreigabe(
  u: Pick<UpdateZeile, 'art' | 'version' | 'ring' | 'staende'> & { zurueckgezogen: boolean },
  alle: readonly { art: Art; version: string; ring: Ring | null }[],
): boolean {
  if (u.ring !== null || u.zurueckgezogen || Object.keys(u.staende).length > 0) return false;
  // A newer package of the same kind replaces it; a released image that is as new brings the
  // same agent anyway.
  return !alle.some((a) => {
    const v = versionVergleich(a.version, u.version);
    return (
      (a.art === u.art && v > 0) ||
      (u.art === 'agent' && a.art === 'image' && a.ring !== null && v >= 0)
    );
  });
}

/** Remind a year before the Secure Boot certificate of the newest update ends (0.126.0). */
export const SECURE_BOOT_ERINNERUNG_TAGE = 365;

export interface SecureBootHinweis {
  version: string;
  gueltig_bis: string;
  abgelaufen: boolean;
}

/**
 * Hint for the page: the newest update (sorted newest first) that came with a certificate, if
 * that certificate ends within a year or has ended. Players still start afterwards.
 */
export function secureBootHinweis(
  updates: readonly { version: string; secure_boot: SecureBootZertifikat | null }[],
  jetzt = new Date(),
): SecureBootHinweis | null {
  const neueste = updates.find((u) => u.secure_boot);
  if (!neueste?.secure_boot) return null;
  const bis = Date.parse(neueste.secure_boot.gueltig_bis);
  if (bis - jetzt.getTime() > SECURE_BOOT_ERINNERUNG_TAGE * 86_400_000) return null;
  return {
    version: neueste.version,
    gueltig_bis: neueste.secure_boot.gueltig_bis,
    abgelaufen: bis <= jetzt.getTime(),
  };
}

/** Per update (sorted newest first): the next older version signed with another certificate. */
export function secureBootWechsel(
  updates: readonly { version: string; secure_boot: SecureBootZertifikat | null }[],
): (string | null)[] {
  return updates.map((u, i) => {
    if (!u.secure_boot) return null;
    const aelter = updates.slice(i + 1).find((a) => a.secure_boot);
    return aelter && aelter.secure_boot!.fingerabdruck !== u.secure_boot.fingerabdruck
      ? aelter.version
      : null;
  });
}

/** States in which a screen still needs the files of an update. */
const IN_GEBRAUCH = ['aktuell', 'laedt', 'bereit', 'einspielen', 'pruefung'];

/** The fields of UpdateStand are those of the image; the agent package has its own. */
export interface BildschirmStand extends UpdateStand {
  id: string;
  kuerzel: string;
  name: string;
  ring: Ring;
  agent: UpdateStand;
}

export interface UpdatesSeite {
  pruefungen: PruefungZeile[];
  updates: UpdateZeile[];
  bildschirme: BildschirmStand[];
  secureBoot: SecureBootHinweis | null;
}

/** „S-01, S-02“, at most five, then „und 3 weitere“. */
function kuerzelListe(liste: readonly { kuerzel: string }[]): string {
  const namen = liste.slice(0, 5).map((b) => b.kuerzel);
  const rest = liste.length - namen.length;
  return namen.join(', ') + (rest > 0 ? ` und ${rest} weitere` : '');
}

/**
 * Warning before releasing `version` to `ring`: a ring skipped, a screen of an earlier ring
 * that failed, went back or does not run the version yet, or the previous ring released only
 * recently. It warns, it does not block.
 */
export function freigabeWarnung(
  u: { version: string; ring: Ring | null; freigegeben_am: Date | null },
  ring: Ring,
  bildschirme: readonly (Pick<BildschirmStand, 'kuerzel' | 'ring'> & UpdateStand)[],
  jetzt = new Date(),
): string | undefined {
  if (ring === 0 || (u.ring !== null && u.ring >= ring)) return undefined;
  const vorher = (ring - 1) as Ring;
  if (u.ring === null || u.ring < vorher) {
    return `${RING_TEXT[vorher]} hat diese Version noch nicht bekommen.`;
  }
  const texte: string[] = [];
  const frueher = bildschirme.filter((b) => b.ring < ring);
  const istProblem = (b: UpdateStand) =>
    b.update_version === u.version && (b.zustand === 'fehler' || b.zustand === 'zurueckgesetzt');
  const probleme = frueher.filter(istProblem);
  if (probleme.length > 0) {
    texte.push(`Fehler oder zurückgesetzt in einem früheren Ring: ${kuerzelListe(probleme)}.`);
  }
  // Runs there, but may still go back.
  const pruefung = frueher.filter(
    (b) => b.update_version === u.version && b.zustand === 'pruefung',
  );
  if (pruefung.length > 0) {
    texte.push(`Wird in einem früheren Ring noch geprüft: ${kuerzelListe(pruefung)}.`);
  }
  // Only screens that get this version and have a device; others would warn forever.
  const offen = frueher.filter(
    (b) =>
      !istProblem(b) &&
      b.ziel === u.version &&
      b.player_version !== null &&
      versionVergleich(b.player_version, u.version) < 0,
  );
  if (offen.length > 0) {
    texte.push(`Noch nicht aktuell in einem früheren Ring: ${kuerzelListe(offen)}.`);
  }
  if (u.freigegeben_am) {
    const stunden = (jetzt.getTime() - u.freigegeben_am.getTime()) / 3_600_000;
    if (stunden < RING_WARTEZEIT_STUNDEN) {
      texte.push(
        `${RING_TEXT[vorher]} hat die Freigabe erst seit ${Math.max(0, Math.floor(stunden))} Stunden (empfohlen: ${RING_WARTEZEIT_STUNDEN}).`,
      );
    }
  }
  return texte.length > 0 ? texte.join(' ') : undefined;
}

interface StandRoh {
  aktiv: boolean;
  version: string | null;
  image: string | null;
  ring: Ring;
  image_stand: Meldung | null;
  agent_stand: Meldung | null;
}

const MELDUNG = (tabelle: string) => `
  CASE WHEN ${tabelle}.player_id IS NOT NULL THEN jsonb_build_object(
    'update_version', ${tabelle}.version, 'zustand', ${tabelle}.zustand,
    'meldung', ${tabelle}.meldung, 'bytes', ${tabelle}.bytes, 'gesamt', ${tabelle}.gesamt,
    'seit', to_char(${tabelle}.aktualisiert_am AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"')
  ) END`;

/** Columns and joins of StandRoh, for a query with the screen as „b“. */
const STAND_SPALTEN = `(p.id IS NOT NULL) AS aktiv, p.version, p.image, b.update_ring AS ring,
  ${MELDUNG('si')} AS image_stand, ${MELDUNG('sa')} AS agent_stand`;
const STAND_JOINS = `
  LEFT JOIN player p ON p.bildschirm_id = b.id AND p.gesperrt_am IS NULL AND p.ersetzt_am IS NULL
  LEFT JOIN player_update_stand si ON si.player_id = p.id AND si.art = 'image'
  LEFT JOIN player_update_stand sa ON sa.player_id = p.id AND sa.art = 'agent'`;

const OHNE_MELDUNG: Meldung = {
  update_version: null,
  zustand: null,
  meldung: null,
  bytes: null,
  gesamt: null,
  seit: null,
};

function freigabenAus(
  zeilen: readonly { art: Art; version: string; ring: Ring | null }[],
  art: Art,
): Freigabe[] {
  return zeilen
    .filter((u) => u.art === art && u.ring !== null)
    .map((u) => ({ version: u.version, ring: u.ring }) as Freigabe);
}

/** State of image and agent package of a screen against the releases. */
function standAus(
  r: StandRoh,
  updates: readonly { art: Art; version: string; ring: Ring | null }[],
): { image: UpdateStand; agent: UpdateStand } {
  const images = freigabenAus(updates, 'image');
  const system = systemVersion(r.image, r.version);
  const image = imageStand(
    r.image_stand ?? OHNE_MELDUNG,
    r.aktiv,
    system,
    zielFuer(images, r.ring)?.version ?? null,
  );
  const agent = agentStand(
    r.agent_stand ?? OHNE_MELDUNG,
    r.aktiv,
    agentVersion(r.version),
    system,
    agentZielFuer(freigabenAus(updates, 'agent'), images, r.ring, imageVersion(r.image))?.version ??
      null,
  );
  // The device has one command for both: with an image waiting, that one comes first.
  if (image.jetzt) agent.jetzt = null;
  if (image.erneut) agent.erneut = null;
  return { image, agent };
}

export async function updatesSeite(c: PoolClient, jetzt = new Date()): Promise<UpdatesSeite> {
  const pruefungen = await c.query<PruefungZeile>(
    `SELECT id, dateiname, groesse::text, sha256, status, meldung, version, erstellt_von_name,
            erstellt_am
       FROM update_pruefungen ORDER BY erstellt_am DESC LIMIT 10`,
  );
  const updates = await c.query<{
    art: Art;
    version: string;
    ring: Ring | null;
    freigegeben_am: Date | null;
    erstellt_am: Date;
    gebaut_am: Date | null;
    paket_sha256: string | null;
    secure_boot: SecureBootZertifikat | null;
    zurueckgezogen: boolean;
  }>(
    `SELECT u.art, u.version, u.ring, u.freigegeben_am, u.erstellt_am, u.gebaut_am, u.secure_boot,
            EXISTS (SELECT 1 FROM audit_log a
              WHERE a.modul = 'updates' AND a.aktion = 'zurueckgezogen'
                AND a.objekt = u.version AND coalesce(a.details ->> 'art', 'image') = u.art
                AND a.zeit > u.erstellt_am) AS zurueckgezogen,
            (SELECT p.sha256 FROM update_pruefungen p
              WHERE p.version = u.version AND p.art = u.art AND p.status = 'ok'
              ORDER BY p.erstellt_am DESC LIMIT 1) AS paket_sha256
       FROM image_updates u`,
  );
  const zeilen = await c.query<StandRoh & { id: string; kuerzel: string; name: string }>(
    `SELECT b.id, 'S-' || lpad(b.nummer::text, 2, '0') AS kuerzel, b.name, ${STAND_SPALTEN}
       FROM bildschirme b ${STAND_JOINS}
      WHERE b.ausgemustert_am IS NULL
      ORDER BY b.nummer`,
  );
  const bildschirme: BildschirmStand[] = zeilen.rows.map((r) => {
    const { image, agent } = standAus(r, updates.rows);
    return { id: r.id, kuerzel: r.kuerzel, name: r.name, ring: r.ring, ...image, agent };
  });
  // Newest first; the same version: image before agent package.
  const sortiert = updates.rows.sort(
    (a, b) => versionVergleich(b.version, a.version) || (a.art === 'image' ? -1 : 1),
  );
  const images = sortiert.filter((u) => u.art === 'image');
  const wechsel = secureBootWechsel(images);
  return {
    pruefungen: pruefungen.rows,
    updates: sortiert.map(({ zurueckgezogen, ...u }) => {
      const staendeVon = bildschirme.map((b) => (u.art === 'agent' ? { ...b, ...b.agent } : b));
      const warnungen: Partial<Record<Ring, string>> = {};
      for (const r of RINGE) {
        const w = freigabeWarnung(u, r, staendeVon, jetzt);
        if (w) warnungen[r] = w;
      }
      const staende: Record<string, number> = {};
      for (const b of staendeVon) {
        const z =
          b.player_version === u.version && b.zustand !== 'pruefung'
            ? 'aktuell'
            : b.update_version === u.version
              ? b.zustand
              : null;
        if (z) staende[z] = (staende[z] ?? 0) + 1;
      }
      const loeschbar = u.ring === null && !IN_GEBRAUCH.some((z) => staende[z]);
      return {
        ...u,
        warnungen,
        staende,
        loeschbar,
        neu: wartetAufFreigabe({ ...u, staende, zurueckgezogen }, sortiert),
        secure_boot_anders_als:
          u.art === 'image'
            ? (wechsel[images.findIndex((i) => i.version === u.version)] ?? null)
            : null,
      };
    }),
    bildschirme,
    secureBoot: secureBootHinweis(images, jetzt),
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
  art: Art = 'image',
): Promise<void> {
  const r = await c.query<{ ring: Ring | null }>(
    `UPDATE image_updates u SET ring = $2,
            freigegeben_am = CASE WHEN $2::smallint IS NULL THEN NULL ELSE now() END
       FROM (SELECT ring FROM image_updates WHERE version = $1 AND art = $3) alt
      WHERE u.version = $1 AND u.art = $3
      RETURNING alt.ring`,
    [version, ring, art],
  );
  if (r.rowCount === 0) throw new UpdateFehler('Dieses Update gibt es nicht mehr.');
  await writeAudit(c, {
    benutzer: von,
    modul: 'updates',
    aktion: ring === null ? 'zurueckgezogen' : 'freigegeben',
    objekt: version,
    ergebnis: 'ok',
    details: { art, vorher: r.rows[0]!.ring, nachher: ring },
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

/**
 * Deletes an update that is not released and that no screen runs, loads or installs
 * (decision 12/2026), with its uploads; returns the checksums of files no other update
 * needs, for the caller to remove from the media store after the commit.
 */
export async function updateLoeschen(
  c: PoolClient,
  version: string,
  von: Handelnd,
  ip: string | null,
  art: Art = 'image',
): Promise<string[]> {
  const u = await c.query<{ ring: Ring | null; inhalt: string }>(
    `SELECT ring, umschlag ->> 'inhalt' AS inhalt FROM image_updates
      WHERE version = $1 AND art = $2 FOR UPDATE`,
    [version, art],
  );
  const zeile = u.rows[0];
  if (!zeile) throw new UpdateFehler('Dieses Update gibt es nicht mehr.');
  if (zeile.ring !== null) {
    throw new UpdateFehler(
      'Ein freigegebenes Update lässt sich nicht löschen. Ziehe die Freigabe zuerst zurück.',
    );
  }
  const geraete = await c.query<{
    version: string | null;
    image: string | null;
    in_arbeit: boolean;
  }>(
    `SELECT p.version, p.image,
            coalesce(s.version = $1 AND s.zustand = ANY ($2::text[]), false) AS in_arbeit
       FROM player p
       LEFT JOIN player_update_stand s ON s.player_id = p.id AND s.art = $3
      WHERE p.gesperrt_am IS NULL AND p.ersetzt_am IS NULL`,
    [version, IN_GEBRAUCH, art],
  );
  const laeuft = (g: { version: string | null; image: string | null }) =>
    art === 'agent' ? agentVersion(g.version) : systemVersion(g.image, g.version);
  if (geraete.rows.some((g) => g.in_arbeit || laeuft(g) === version)) {
    throw new UpdateFehler(
      'Dieses Update läuft auf einem Bildschirm oder wird gerade geladen oder eingespielt.',
    );
  }
  let dateien: string[] = [];
  try {
    const i = JSON.parse(zeile.inhalt) as {
      system?: { sha256?: string };
      kernel?: { sha256?: string };
      paket?: { sha256?: string };
    };
    dateien = [i.system?.sha256, i.kernel?.sha256, i.paket?.sha256].filter(
      (x): x is string => typeof x === 'string' && /^[0-9a-f]{64}$/.test(x),
    );
  } catch {
    // Without readable content only the record goes.
  }
  await c.query('DELETE FROM image_updates WHERE version = $1 AND art = $2', [version, art]);
  await c.query('DELETE FROM update_pruefungen WHERE version = $1 AND art = $2', [version, art]);
  // Files another update still needs (same kernel, say) stay.
  const andere = await c.query<{ inhalt: string }>(
    `SELECT umschlag ->> 'inhalt' AS inhalt FROM image_updates`,
  );
  const behalten = andere.rows.map((x) => x.inhalt).join('\n');
  const frei = dateien.filter((d) => !behalten.includes(d));
  await writeAudit(c, {
    benutzer: von,
    modul: 'updates',
    aktion: 'geloescht',
    objekt: version,
    ergebnis: 'ok',
    details: { art, dateien: frei.length },
    ip,
  });
  return frei;
}

/** Deletes the record of a failed check (the uploaded file is gone already). */
export async function pruefungLoeschen(
  c: PoolClient,
  id: string,
  von: Handelnd,
  ip: string | null,
): Promise<void> {
  const r = await c.query<{ dateiname: string }>(
    "DELETE FROM update_pruefungen WHERE id = $1 AND status = 'fehler' RETURNING dateiname",
    [id],
  );
  const p = r.rows[0];
  if (!p) throw new UpdateFehler('Nur fehlgeschlagene Prüfungen lassen sich löschen.');
  await writeAudit(c, {
    benutzer: von,
    modul: 'updates',
    aktion: 'pruefung_geloescht',
    objekt: p.dateiname,
    ergebnis: 'ok',
    ip,
  });
}

/** Sends an update command to one screen if its state allows it; returns version and name. */
async function updateBefehlSenden(
  art: 'update_jetzt' | 'update_erneut',
  c: PoolClient,
  bildschirmId: string,
  von: Handelnd,
  ip: string | null,
): Promise<{ version: string; name: string; paket: Art }> {
  const { rows } = await c.query<
    StandRoh & {
      id: string;
      bereich_id: string;
      name: string;
    }
  >(
    `SELECT b.id, b.bereich_id, b.name, ${STAND_SPALTEN}
       FROM bildschirme b ${STAND_JOINS}
      WHERE b.id = $1 AND b.ausgemustert_am IS NULL`,
    [bildschirmId],
  );
  const b = rows[0];
  if (!b) throw new UpdateFehler('Diesen Bildschirm gibt es nicht.');
  const updates = await c.query<{ art: Art; version: string; ring: Ring | null }>(
    'SELECT art, version, ring FROM image_updates WHERE ring IS NOT NULL',
  );
  const stand = standAus(b, updates.rows);
  const feld = art === 'update_jetzt' ? 'jetzt' : 'erneut';
  const version = stand.image[feld] ?? stand.agent[feld];
  if (!version) {
    throw new UpdateFehler(
      art === 'update_jetzt'
        ? `Für ${b.name} wartet gerade kein Update, das sich jetzt einspielen lässt.`
        : `${b.name} meldet gerade keinen Fehler mit einem Update, der sich erneut versuchen lässt.`,
    );
  }
  await sendBefehl(c, b, art, von, ip);
  return { version, name: b.name, paket: stand.image[feld] ? 'image' : 'agent' };
}

/**
 * „Update jetzt einspielen“ for one screen (spec 6.6): only if a released update waits for the
 * night window or is ready and the agent knows the command. Returns the version and the name.
 */
export function updateJetztSenden(
  c: PoolClient,
  bildschirmId: string,
  von: Handelnd,
  ip: string | null,
): Promise<{ version: string; name: string; paket: Art }> {
  return updateBefehlSenden('update_jetzt', c, bildschirmId, von, ip);
}

/**
 * „Update erneut versuchen“ for one screen (0.122.0): the device forgets the error or the
 * rollback of this version and tries it again in the next window.
 */
export function updateErneutSenden(
  c: PoolClient,
  bildschirmId: string,
  von: Handelnd,
  ip: string | null,
): Promise<{ version: string; name: string; paket: Art }> {
  return updateBefehlSenden('update_erneut', c, bildschirmId, von, ip);
}
