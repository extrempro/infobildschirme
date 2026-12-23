// Interface to the agent on localhost (agent/internal/local).
import { livePruefen, manifestPruefen, type Live, type Manifest } from '@infobildschirme/manifest';

export interface Status {
  zustand: 'koppeln' | 'bereit' | 'neu_koppeln' | 'gesperrt';
  code?: string;
  neu_laden: number;
  identifizieren_bis?: string;
  testbild_bis?: string;
  /** Bright page of the check after an update (agent bildpruefung). */
  pruefseite_bis?: string;
  manifest_version?: string;
  logo: boolean;
  agent: string;
}

const TIMEOUT_MS = 5000;

export async function statusHolen(): Promise<Status> {
  const r = await fetch('api/status', {
    cache: 'no-store',
    signal: AbortSignal.timeout(TIMEOUT_MS),
  });
  if (!r.ok) throw new Error(`Status ${r.status}`);
  return (await r.json()) as Status;
}

/** Active manifest, checked against the schema; null when the agent has none. */
export async function manifestHolen(): Promise<Manifest | null> {
  const r = await fetch('api/manifest', {
    cache: 'no-store',
    signal: AbortSignal.timeout(TIMEOUT_MS),
  });
  if (r.status === 404) return null;
  if (!r.ok) throw new Error(`Manifest ${r.status}`);
  return manifestPruefen(await r.json());
}

export type Lebenszeichen = 'playlist' | 'wegweiser' | 'rueckfall' | 'aus' | 'koppeln' | 'notfall';

/** Tells the agent that the UI is alive and what it shows (watchdog, display on/off). */
export interface WiedergabeStand {
  playlist_id: string;
  playlist: string;
  /** Position of the slide shown, from 1. */
  folie: number;
  folien: number;
}

export async function lebenszeichen(
  zustand: Lebenszeichen,
  stand?: WiedergabeStand | null,
  gesundheit?: { fehler: number; verworfen: number },
  /** Agent version this page was loaded from (health check after an agent update). */
  agent?: string,
): Promise<boolean> {
  const res = await fetch('api/lebenszeichen', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ zustand, ...(stand ?? {}), ...(gesundheit ?? {}), agent }),
    signal: AbortSignal.timeout(TIMEOUT_MS),
  });
  return res.ok;
}

/** Content of the info panel (agent/internal/diagnose); holds no secrets. */
export interface Diagnose {
  rechnername: string;
  schnittstellen: { name: string; mac?: string; aktiv: boolean; adressen: string[] }[];
  router?: string;
  /** Only with a VPN client in the image. */
  vpn?: { zustand: string; text: string; adresse?: string };
  server: string;
  gateway?: string;
  gekoppelt: boolean;
  verbunden: boolean;
  fehler?: string;
  fehler_seit?: string;
  /** System time (UTC) and whether NTP synchronised it. */
  uhrzeit?: string;
  synchronisiert: boolean;
  agent: string;
  image: string;
  /** Rotation of the picture the kiosk uses (degrees); missing with older agents. */
  drehung?: number;
  manifest?: string;
  /** Manufacturer and model, how the display is switched (agent 0.109.0). */
  geraet?: string;
  display?: string;
  /** Check chain: the first failed step ends it, the steps after it are „offen“. */
  pruefung: { schritte: Schritt[]; geprueft_um?: string };
  /** Newest first, at most 10. */
  verlauf: { zeit: string; text: string }[];
}

export interface Schritt {
  id: string;
  name: string;
  zustand: 'ok' | 'warnung' | 'fehler' | 'offen';
  text: string;
  detail?: string;
  tun?: string;
}

export async function diagnoseHolen(): Promise<Diagnose> {
  const r = await fetch('api/diagnose', {
    cache: 'no-store',
    signal: AbortSignal.timeout(TIMEOUT_MS),
  });
  if (!r.ok) throw new Error(`Diagnose ${r.status}`);
  return (await r.json()) as Diagnose;
}

/** Runs the active tests (DNS, VPN server, admin server) and answers like diagnoseHolen. */
export async function diagnosePruefen(): Promise<Diagnose> {
  const r = await fetch('api/diagnose/pruefen', {
    method: 'POST',
    cache: 'no-store',
    signal: AbortSignal.timeout(20_000),
  });
  if (!r.ok) throw new Error(`Prüfung ${r.status}`);
  return (await r.json()) as Diagnose;
}

/** Live figures of the data sources the manifest names (spec 8.3); null when none or invalid. */
export async function liveHolen(): Promise<Live | null> {
  const r = await fetch('api/live', {
    cache: 'no-store',
    signal: AbortSignal.timeout(TIMEOUT_MS),
  });
  if (r.status === 404) return null;
  if (!r.ok) throw new Error(`Live ${r.status}`);
  return livePruefen(await r.json());
}
