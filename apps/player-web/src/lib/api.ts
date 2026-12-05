// Interface to the agent on localhost (agent/internal/local).
import { manifestPruefen, type Manifest } from '@infobildschirme/manifest';

export interface Status {
  zustand: 'koppeln' | 'bereit' | 'gesperrt';
  code?: string;
  neu_laden: number;
  identifizieren_bis?: string;
  manifest_version?: string;
  logo: boolean;
  agent: string;
}

const TIMEOUT_MS = 5000;

export async function statusHolen(): Promise<Status> {
  const r = await fetch('/api/status', {
    cache: 'no-store',
    signal: AbortSignal.timeout(TIMEOUT_MS),
  });
  if (!r.ok) throw new Error(`Status ${r.status}`);
  return (await r.json()) as Status;
}

/** Active manifest, checked against the schema; null when the agent has none. */
export async function manifestHolen(): Promise<Manifest | null> {
  const r = await fetch('/api/manifest', {
    cache: 'no-store',
    signal: AbortSignal.timeout(TIMEOUT_MS),
  });
  if (r.status === 404) return null;
  if (!r.ok) throw new Error(`Manifest ${r.status}`);
  return manifestPruefen(await r.json());
}

export type Lebenszeichen = 'playlist' | 'rueckfall' | 'aus' | 'koppeln';

/** Tells the agent that the UI is alive and what it shows (watchdog, display on/off). */
export async function lebenszeichen(zustand: Lebenszeichen): Promise<void> {
  await fetch('/api/lebenszeichen', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ zustand }),
    signal: AbortSignal.timeout(TIMEOUT_MS),
  });
}
