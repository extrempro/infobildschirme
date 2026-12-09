// Fetches the Spielplan-API (spec 8.1) through `holen` (limits and SSRF checks) and reads
// the answer through the adapter.
import { AufbauFehler, auslesen, type Ergebnis } from './adapter.ts';
import { holen as standardHolen, HolenFehler, type Holer } from './holen.ts';

export class AbrufFehler extends Error {}

export interface AbrufOptionen {
  holen?: Holer;
  timeoutMs?: number;
  maxBytes?: number;
  /** Only for tests on one machine (SPIELPLAN_ERLAUBE_LOOPBACK). */
  loopback?: boolean;
}

export const MAX_BYTES = 50 * 1024 * 1024;

/** Fetches and reads the API; errors carry a fixed German message for the log. */
export async function spielplanAbrufen(url: string, o: AbrufOptionen = {}): Promise<Ergebnis> {
  let antwort;
  try {
    antwort = await (o.holen ?? standardHolen)(url, {
      timeoutMs: o.timeoutMs ?? 60_000,
      maxBytes: o.maxBytes ?? MAX_BYTES,
      loopback: o.loopback,
    });
  } catch (err) {
    throw new AbrufFehler(err instanceof HolenFehler ? err.message : 'API nicht erreichbar');
  }
  if (antwort.status < 200 || antwort.status >= 300) {
    throw new AbrufFehler(`API antwortet mit Fehler ${antwort.status}`);
  }
  let json: unknown;
  try {
    json = JSON.parse(antwort.text);
  } catch {
    throw new AbrufFehler('Antwort der API ist kein gültiges JSON');
  }
  try {
    return auslesen(json);
  } catch (err) {
    if (err instanceof AufbauFehler) throw new AbrufFehler(err.message);
    throw err;
  }
}
