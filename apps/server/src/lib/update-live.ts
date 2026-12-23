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

export type SchrittStand = 'erledigt' | 'aktiv' | 'offen' | 'fehler';

/** Way of an update on a screen (spec 6.6). */
export const SCHRITTE = [
  { zustand: 'wartet', text: 'Wartet' },
  { zustand: 'laedt', text: 'Lädt' },
  { zustand: 'bereit', text: 'Bereit' },
  { zustand: 'einspielen', text: 'Spielt ein und startet neu' },
  { zustand: 'aktuell', text: 'Aktuell' },
] as const;

/**
 * The steps of a screen for its state; an error or a rollback marks the step where it
 * happened (after loading: at „Spielt ein“, otherwise at the step reached).
 */
export function schritte(
  zustand: string | null,
  art: 'image' | 'agent' = 'image',
): { text: string; stand: SchrittStand }[] {
  // An agent package restarts only the agent, not the device.
  const alle = SCHRITTE.map((s) => ({
    zustand: s.zustand,
    text: art === 'agent' && s.zustand === 'einspielen' ? 'Spielt ein' : s.text,
  }));
  const index = alle.findIndex((s) => s.zustand === zustand);
  if (index >= 0) {
    return alle.map((s, i) => ({
      text: s.text,
      stand: i < index || zustand === 'aktuell' ? 'erledigt' : i === index ? 'aktiv' : 'offen',
    }));
  }
  if (zustand === 'fehler' || zustand === 'zurueckgesetzt') {
    const bei = zustand === 'zurueckgesetzt' ? 3 : 1;
    return alle.map((s, i) => ({
      text: i === bei ? (zustand === 'zurueckgesetzt' ? 'Zurückgesetzt' : 'Fehler') : s.text,
      stand: i < bei ? 'erledigt' : i === bei ? 'fehler' : 'offen',
    }));
  }
  return alle.map((s) => ({ text: s.text, stand: 'offen' }));
}
