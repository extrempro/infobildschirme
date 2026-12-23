// Texts of the live view of „Verwaltung › Updates“ (spec 6.6): version from the file name,
// sizes, progress with speed and time left, the steps of a screen. Pure functions.

const zahl1 = new Intl.NumberFormat('de-DE', {
  maximumFractionDigits: 1,
  minimumFractionDigits: 1,
});
const zahl0 = new Intl.NumberFormat('de-DE', { maximumFractionDigits: 0 });

const PAKETNAME =
  /^infobildschirme-(update|agent)_([0-9]+\.[0-9]+\.[0-9]+(?:-[A-Za-z0-9.]+)?)\.tar$/i;

/** „0.40.0“ from „infobildschirme-update_0.40.0.tar“; null for other names. */
export function versionAusName(name: string): string | null {
  return PAKETNAME.exec(name.trim())?.[2] ?? null;
}

/** Whether a version is three numbers; others get no „Jetzt einspielen“ and are refused. */
export const istReleaseVersion = (v: string): boolean =>
  /^\d{1,4}\.\d{1,4}\.\d{1,4}$/.test(v) && v.length <= 13;

/** Error for a package whose version is not three numbers. */
export const versionFehler = (v: string): string =>
  `Version ${v} geht nicht: erlaubt sind nur drei Zahlen wie 0.140.0, ohne Zusatz.`;

/** Whether the name is that of an agent package („infobildschirme-agent_0.136.0.tar“). */
export function istAgentPaket(name: string): boolean {
  return PAKETNAME.exec(name.trim())?.[1]?.toLowerCase() === 'agent';
}

/** „850 MB“, „1,8 GB“ */
export function groesseText(bytes: number): string {
  const mb = bytes / 1_048_576;
  return mb >= 1024 ? `${zahl1.format(mb / 1024)} GB` : `${zahl0.format(Math.max(mb, 0))} MB`;
}

/** „noch etwa 15 s“, „noch etwa 4 min“, „noch etwa 1 h 10 min“ */
export function restText(sekunden: number): string {
  const s = Math.max(1, Math.round(sekunden));
  if (s < 60) return `noch etwa ${s} s`;
  const min = Math.round(s / 60);
  if (min < 60) return `noch etwa ${min} min`;
  return `noch etwa ${Math.floor(min / 60)} h ${min % 60} min`;
}

/**
 * „1,2 von 1,8 GB · 45 MB/s · noch etwa 15 s“; speed and time left only with a rate
 * (bytes per second) above zero.
 */
export function fortschrittText(bytes: number, gesamt: number, rate: number | null): string {
  const teile = [`${groesseText(bytes)} von ${groesseText(gesamt)}`];
  if (rate !== null && rate > 0 && bytes < gesamt) {
    const mbs = rate / 1_048_576;
    teile.push(`${mbs < 10 ? zahl1.format(mbs) : zahl0.format(mbs)} MB/s`);
    teile.push(restText((gesamt - bytes) / rate));
  }
  return teile.join(' · ');
}

/** Percent 0–100 (whole numbers, 100 only when complete). */
export function prozent(bytes: number, gesamt: number): number {
  if (gesamt <= 0) return 0;
  const p = Math.floor((bytes / gesamt) * 100);
  return Math.min(bytes >= gesamt ? 100 : 99, Math.max(0, p));
}

/** Bytes per second between two reports; null without progress or time. */
export function rate(
  vorher: { bytes: number; zeit: number } | undefined,
  jetzt: { bytes: number; zeit: number },
): number | null {
  if (!vorher) return null;
  const dt = (jetzt.zeit - vorher.zeit) / 1000;
  const db = jetzt.bytes - vorher.bytes;
  return dt > 0 && db >= 0 ? db / dt : null;
}

/** Whether version `a` is older than `b`. */
export const aelter = (a: string, b: string): boolean =>
  a.localeCompare(b, undefined, { numeric: true }) < 0;

/** What the page needs of the state of an image or agent package on a screen. */
export interface StandAnzeige {
  player_version: string | null;
  ziel: string | null;
  update_version: string | null;
  zustand: string | null;
  seit: string | null;
}

/** Version the screen will get; null if it runs it already or a newer one. */
export function zielVersion(s: StandAnzeige): string | null {
  if (!s.ziel || (s.player_version && !aelter(s.player_version, s.ziel))) return null;
  return s.ziel;
}

/**
 * State shown once per cell. An update on its way or with a problem comes first; a target the
 * device has not reported on counts as waiting. Otherwise `mindest` decides, the last release
 * that changed this part (versionen.ts): a lower number than the newest release is not by
 * itself out of date. null = no device.
 */
export function anzeigeZustand(s: StandAnzeige, mindest: string): string | null {
  if (s.zustand && s.update_version && s.zustand !== 'aktuell') return s.zustand;
  if (zielVersion(s)) return 'wartet';
  if (!s.player_version) return null;
  return aelter(s.player_version, mindest) ? 'noetig' : 'aktuell';
}

/**
 * How many running devices have a current version of a part, and how many do not; one still in
 * its health check may go back and counts on its own.
 */
export function zaehlen(
  staende: readonly { player_version: string | null; zustand: string | null }[],
  mindest: string,
): { aktuell: number; noetig: number; pruefung: number } {
  const laufend = staende.filter((s) => s.player_version !== null);
  const pruefung = laufend.filter((s) => s.zustand === 'pruefung').length;
  const noetig = laufend.filter(
    (s) => s.zustand !== 'pruefung' && aelter(s.player_version!, mindest),
  ).length;
  return { aktuell: laufend.length - noetig - pruefung, noetig, pruefung };
}

/** Version of the report, if it is not the one the cell shows (e.g. an error with an old one). */
export function andereVersion(s: StandAnzeige): string | null {
  const gezeigt = zielVersion(s) ?? s.player_version;
  return s.zustand && s.zustand !== 'aktuell' && s.update_version !== gezeigt
    ? s.update_version
    : null;
}

export const istProblem = (s: StandAnzeige): boolean =>
  s.zustand === 'fehler' || s.zustand === 'zurueckgesetzt';
export const inArbeit = (s: StandAnzeige): boolean =>
  s.zustand === 'laedt' ||
  s.zustand === 'bereit' ||
  s.zustand === 'einspielen' ||
  s.zustand === 'pruefung';

/** Without a report for this long, loading or installing seems stuck. */
export const HAENGT_NACH_MS = 5 * 60_000;
/** The health check may take ten minutes. */
export const PRUEFUNG_HAENGT_NACH_MS = 15 * 60_000;

/** Whether to show when the device last reported: after a problem, or if it seems stuck. */
export function zeigtMeldezeit(s: StandAnzeige, jetzt: number): boolean {
  if (!s.seit) return false;
  if (istProblem(s)) return true;
  const alter = jetzt - Date.parse(s.seit);
  if (s.zustand === 'pruefung') return alter > PRUEFUNG_HAENGT_NACH_MS;
  return (s.zustand === 'laedt' || s.zustand === 'einspielen') && alter > HAENGT_NACH_MS;
}

/** Order of the screens: problems, updates in progress, waiting or needing one, the rest. */
export function rang(
  b: StandAnzeige & { agent: StandAnzeige },
  mindest: { image: string; agent: string },
): number {
  const beide = [b, b.agent];
  if (beide.some(istProblem)) return 0;
  if (beide.some(inArbeit)) return 1;
  const z = [anzeigeZustand(b, mindest.image), anzeigeZustand(b.agent, mindest.agent)];
  return z.includes('wartet') || z.includes('noetig') ? 2 : 3;
}
