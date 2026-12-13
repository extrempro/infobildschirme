// Helpers of the diagnosis page (spec 6.4, from 0.79.0): absolute values, signal quality,
// agent versions behind missing values, the selftest result as a list.

/** First agent version that reports a value or knows a command. */
export const AB_AGENT = {
  netz: '0.17.0',
  screenshot: '0.18.0',
  logs: '0.18.0',
  testbild: '0.19.0',
  display: '0.19.0',
  update_jetzt: '0.26.0',
  speicherFrei: '0.68.0',
  uhr: '0.69.0',
  hdmi: '0.69.0',
  start: '0.69.0',
  selbsttest: '0.69.0',
  wiedergabe: '0.70.0',
  verbindung: '0.71.0',
  hardware: '0.71.0',
  abgleich: '0.71.0',
  ramCpu: '0.79.0',
  prozesse: '0.81.0',
} as const;
export type AbAgent = keyof typeof AB_AGENT;

function teile(v: string): [number, number, number] | null {
  const m = /(\d+)\.(\d+)\.(\d+)$/.exec(v);
  return m ? [Number(m[1]), Number(m[2]), Number(m[3])] : null;
}

/** a < b for versions „1.2.3“ (also at the end of „debian-13-1.2.3“); false if unknown. */
export function versionAelter(a: string | null, b: string | null): boolean {
  const x = a ? teile(a) : null;
  const y = b ? teile(b) : null;
  if (!x || !y) return false;
  for (let i = 0; i < 3; i++) if (x[i] !== y[i]) return x[i]! < y[i]!;
  return false;
}

/** Release version at the end of the image name („debian-13-0.72.0“ → „0.72.0“). */
export function imageVersion(image: string | null): string | null {
  const t = image ? teile(image) : null;
  return t ? t.join('.') : null;
}

/**
 * Why a value is missing: the agent is too old for it („braucht Agent ab 0.70.0“) or it has
 * not reported yet.
 */
export function fehltGrund(was: AbAgent, agent: string | null): string {
  const ab = AB_AGENT[was];
  if (agent && versionAelter(agent, ab)) return `braucht Agent ab ${ab}, der Player hat ${agent}`;
  return agent ? 'noch keine Meldung seit dem Start' : `braucht Agent ab ${ab}`;
}

/** WLAN signal in words: good from −67 dBm, weak below the warning limit (−80 dBm). */
export function signalGuete(dbm: number | null, schwachUnter = -80): string | null {
  if (dbm === null) return null;
  if (dbm >= -67) return 'gut';
  return dbm < schwachUnter ? 'schwach' : 'mittel';
}

const gb = (n: number) => n.toLocaleString('de-DE', { maximumFractionDigits: 1 });

/**
 * „18,2 von 29,5 GB belegt (62 %)“ from the share in use and the free space (the agent
 * reports both, the size follows).
 */
export function speicherText(prozent: number | null, freiGb: number | null): string | null {
  if (prozent === null) return null;
  const p = Math.round(prozent);
  if (freiGb === null || prozent >= 100) return `${p} % belegt`;
  const gesamt = freiGb / (1 - prozent / 100);
  return `${gb(gesamt - freiGb)} von ${gb(gesamt)} GB belegt (${p} %)`;
}

/** „2,1 von 7,6 GB belegt (28 %)“ from the share in use and the size in MB (agent 0.79.0). */
export function ramText(prozent: number | null, gesamtMb: number | null): string | null {
  if (prozent === null) return null;
  const p = Math.round(prozent);
  if (gesamtMb === null) return `${p} % belegt`;
  const gesamt = gesamtMb / 1024;
  return `${gb((gesamt * prozent) / 100)} von ${gb(gesamt)} GB belegt (${p} %)`;
}

/** The selftest answer „✓ DNS ok · ✗ Keine Inhalte“ as a list; null for other text. */
export function selbsttestPunkte(meldung: string | null): { ok: boolean; text: string }[] | null {
  if (!meldung || !/^[✓✗] /.test(meldung)) return null;
  return meldung
    .split(' · ')
    .map((t) => t.trim())
    .filter((t) => /^[✓✗] /.test(t))
    .map((t) => ({ ok: t.startsWith('✓'), text: t.slice(2) }));
}

/** The agent answers commands it does not know with this text. */
export const UNBEKANNT = 'Unbekannter Befehl';

/** Mean and maximum of the non-empty values (null without values). */
export function mittelMax(
  werte: readonly (number | null)[],
): { mittel: number; max: number } | null {
  const w = werte.filter((x): x is number => x !== null && Number.isFinite(x));
  if (!w.length) return null;
  return { mittel: w.reduce((a, b) => a + b, 0) / w.length, max: Math.max(...w) };
}

/** One program of the process list (from 0.81.0). */
export interface ProzessZeile {
  name: string;
  anzahl: number;
  ramMb: number;
  cpu: number;
}

/** The answer „Chromium ×12: 1234 MB, 45 % · agent: 30 MB, 1 %“ as rows; null for other text. */
export function prozessZeilen(meldung: string | null): ProzessZeile[] | null {
  if (!meldung) return null;
  const zeilen: ProzessZeile[] = [];
  for (const teil of meldung.split(' · ')) {
    const m = /^(.+?)(?: ×(\d+))?: (\d+) MB, (\d+) %$/.exec(teil.trim());
    if (!m) return null;
    zeilen.push({ name: m[1]!, anzahl: Number(m[2] ?? 1), ramMb: Number(m[3]), cpu: Number(m[4]) });
  }
  return zeilen.length ? zeilen : null;
}
