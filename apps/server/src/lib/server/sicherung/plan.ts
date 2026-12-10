// Planning of the backup runs (spec 12.2): when a run is due, whether it backs up all files or
// only new ones, and which old runs can go without breaking a restore.

export interface SicherungsEinstellung {
  /** Local time of the daily run (Europe/Berlin), "HH:MM". */
  uhrzeit: string;
  /** Number of kept runs. */
  aufbewahrung: number;
  /** Last restore test on the staging instance (YYYY-MM-DD). */
  restoreTestAm: string | null;
  /** Last check that the root CA key is stored offline (YYYY-MM-DD). */
  caAblageAm: string | null;
}

export const STANDARD: SicherungsEinstellung = {
  uhrzeit: '03:15',
  aufbewahrung: 14,
  restoreTestAm: null,
  caAblageAm: null,
};
export const AUFBEWAHRUNG_MIN = 3;
export const AUFBEWAHRUNG_MAX = 365;
/** Restore test once a quarter (spec 12.2). */
export const RESTORE_TEST_TAGE = 92;

const ZONE = 'Europe/Berlin';

function lokal(d: Date): { tag: string; minute: number } {
  const t = Object.fromEntries(
    new Intl.DateTimeFormat('sv-SE', {
      timeZone: ZONE,
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
      hourCycle: 'h23',
    })
      .formatToParts(d)
      .map((p) => [p.type, p.value]),
  );
  return { tag: `${t.year}-${t.month}-${t.day}`, minute: Number(t.hour) * 60 + Number(t.minute) };
}

/**
 * The scheduled run is due when the set time has passed today (local) and no scheduled run
 * started today yet – at most one try a day, also after a failure.
 */
export function geplantFaellig(
  jetzt: Date,
  uhrzeit: string,
  letzterGeplanter: Date | null,
): boolean {
  const [h, m] = uhrzeit.split(':').map(Number) as [number, number];
  const j = lokal(jetzt);
  if (j.minute < h * 60 + m) return false;
  return !letzterGeplanter || lokal(letzterGeplanter).tag !== j.tag;
}

export interface LaufInfo {
  id: string;
  nummer: number;
  status: 'ok' | 'fehler' | 'geloescht' | 'laeuft' | 'angefordert';
  umfang: 'voll' | 'inkrementell' | null;
}

/**
 * Full run when the kept successful runs (newest first) contain no full one: then the
 * oldest kept run never depends on a run that would be deleted.
 */
export function vollNoetig(laeufe: readonly LaufInfo[], aufbewahrung: number): boolean {
  const ok = laeufe.filter((l) => l.status === 'ok').sort((a, b) => b.nummer - a.nummer);
  return !ok.slice(0, Math.max(aufbewahrung - 1, 0)).some((l) => l.umfang === 'voll');
}

/**
 * Runs to delete: older than the newest `aufbewahrung` successful runs – except the full
 * run they build on and the incremental runs between (a restore needs them). Failed runs
 * go once they are older than the kept ones.
 */
export function zuLoeschen(laeufe: readonly LaufInfo[], aufbewahrung: number): LaufInfo[] {
  const alle = laeufe
    .filter((l) => l.status === 'ok' || l.status === 'fehler')
    .sort((a, b) => b.nummer - a.nummer);
  const ok = alle.filter((l) => l.status === 'ok');
  if (ok.length <= aufbewahrung) {
    const grenze = ok.at(-1)?.nummer ?? Number.POSITIVE_INFINITY;
    return alle.filter((l) => l.status === 'fehler' && l.nummer < grenze);
  }
  const behalten = ok.slice(0, aufbewahrung);
  let aeltester = behalten.at(-1)!;
  // back to the full run the oldest kept run depends on
  if (aeltester.umfang !== 'voll') {
    const basis = ok.find((l) => l.nummer < aeltester.nummer && l.umfang === 'voll');
    if (basis) aeltester = basis;
  }
  return alle.filter((l) => l.nummer < aeltester.nummer);
}

/** Folder name of a run: local time and number, e.g. 20261210-031500-42. */
export function ordnerName(jetzt: Date, nummer: number): string {
  const t = Object.fromEntries(
    new Intl.DateTimeFormat('sv-SE', {
      timeZone: ZONE,
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit',
      hourCycle: 'h23',
    })
      .formatToParts(jetzt)
      .map((p) => [p.type, p.value]),
  );
  return `${t.year}${t.month}${t.day}-${t.hour}${t.minute}${t.second}-${nummer}`;
}

/** Stored settings, with defaults for anything missing or invalid. */
export function einstellungLesen(wert: unknown): SicherungsEinstellung {
  const w = (wert && typeof wert === 'object' ? wert : {}) as Record<string, unknown>;
  const datum = (x: unknown) => (typeof x === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(x) ? x : null);
  const a = Number(w.aufbewahrung);
  return {
    uhrzeit:
      typeof w.uhrzeit === 'string' && /^([01]\d|2[0-3]):[0-5]\d$/.test(w.uhrzeit)
        ? w.uhrzeit
        : STANDARD.uhrzeit,
    aufbewahrung:
      Number.isInteger(a) && a >= AUFBEWAHRUNG_MIN && a <= AUFBEWAHRUNG_MAX
        ? a
        : STANDARD.aufbewahrung,
    restoreTestAm: datum(w.restoreTestAm),
    caAblageAm: datum(w.caAblageAm),
  };
}

/** Restore test overdue (never or older than a quarter). */
export function restoreTestFaellig(restoreTestAm: string | null, jetzt = new Date()): boolean {
  if (!restoreTestAm) return true;
  return (
    jetzt.getTime() - Date.parse(`${restoreTestAm}T12:00:00Z`) > RESTORE_TEST_TAGE * 86_400_000
  );
}
