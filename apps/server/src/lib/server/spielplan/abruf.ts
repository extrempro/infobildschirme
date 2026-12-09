// Fetches the Spielplan-API (spec 8.1). The address comes only from the configuration
// (SPIELPLAN_URL); the answer is limited in size and time and read through the adapter.
import { AufbauFehler, auslesen, type Ergebnis } from './adapter.ts';

export class AbrufFehler extends Error {}

export interface AbrufOptionen {
  fetch?: typeof fetch;
  timeoutMs?: number;
  maxBytes?: number;
}

export const MAX_BYTES = 50 * 1024 * 1024;

async function lesen(res: Response, maxBytes: number): Promise<string> {
  const laenge = Number(res.headers.get('content-length') ?? '0');
  if (laenge > maxBytes) throw new AbrufFehler('Antwort der API zu groß');
  if (!res.body) return '';
  const teile: Uint8Array[] = [];
  let summe = 0;
  const reader = res.body.getReader();
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    summe += value.byteLength;
    if (summe > maxBytes) {
      await reader.cancel().catch(() => undefined);
      throw new AbrufFehler('Antwort der API zu groß');
    }
    teile.push(value);
  }
  return Buffer.concat(teile).toString('utf8');
}

/** Fetches and reads the API; errors carry a fixed German message for the log. */
export async function spielplanAbrufen(url: string, o: AbrufOptionen = {}): Promise<Ergebnis> {
  const f = o.fetch ?? fetch;
  let res: Response;
  try {
    res = await f(url, {
      headers: { accept: 'application/json' },
      signal: AbortSignal.timeout(o.timeoutMs ?? 60_000),
    });
  } catch (err) {
    const zeit = err instanceof Error && (err.name === 'TimeoutError' || err.name === 'AbortError');
    throw new AbrufFehler(
      zeit ? 'API antwortet nicht (Zeitüberschreitung)' : 'API nicht erreichbar',
    );
  }
  if (!res.ok) throw new AbrufFehler(`API antwortet mit Fehler ${res.status}`);
  const roh = await lesen(res, o.maxBytes ?? MAX_BYTES);
  let json: unknown;
  try {
    json = JSON.parse(roh);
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
