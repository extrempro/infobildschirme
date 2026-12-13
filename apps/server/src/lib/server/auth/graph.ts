// Group search in the directory (from 0.78.0, decision 12/2026, variant A): with a delegated
// token of the IT person, only on demand, only in memory, at most one hour. The app itself
// keeps no permission for the directory; without the search the group is typed in by hand.
import { z } from 'zod';

const zugaenge = new Map<string, { token: string; bis: number }>();

export function graphMerken(
  benutzerId: string,
  token: string,
  gueltigMs: number,
  jetzt = Date.now(),
) {
  if (gueltigMs <= 0) return;
  zugaenge.set(benutzerId, { token, bis: jetzt + gueltigMs });
}

export function graphToken(benutzerId: string, jetzt = Date.now()): string | null {
  const z = zugaenge.get(benutzerId);
  if (!z) return null;
  // a minute of margin: the token must not run out during the request
  if (z.bis - 60_000 <= jetzt) {
    zugaenge.delete(benutzerId);
    return null;
  }
  return z.token;
}

export function graphVergessen(benutzerId: string): void {
  zugaenge.delete(benutzerId);
}

export interface EntraGruppe {
  id: string;
  name: string;
  beschreibung: string | null;
}

export class GraphAbgelaufen extends Error {}

/** Search text for $search: 2 to 100 characters, without quotes and backslashes. */
export function suchText(q: string): string | null {
  const t = q.replace(/["\\]/g, ' ').replace(/\s+/g, ' ').trim();
  return t.length >= 2 && t.length <= 100 ? t : null;
}

const antwortSchema = z.object({
  value: z
    .array(
      z.object({
        id: z.string().min(1).max(100),
        displayName: z.string().max(256).nullable(),
        description: z.string().max(1024).nullable().optional(),
      }),
    )
    .max(100),
});

/** Groups whose display name contains the text (at most 20). */
export async function gruppenSuchen(
  basis: URL,
  token: string,
  text: string,
  holen: typeof fetch = fetch,
): Promise<EntraGruppe[]> {
  const url = new URL(`${basis.pathname.replace(/\/$/, '')}/v1.0/groups`, basis);
  url.searchParams.set('$search', `"displayName:${text}"`);
  url.searchParams.set('$select', 'id,displayName,description');
  url.searchParams.set('$top', '20');
  url.searchParams.set('$orderby', 'displayName');
  const r = await holen(url, {
    headers: { authorization: `Bearer ${token}`, consistencylevel: 'eventual' },
    signal: AbortSignal.timeout(10_000),
  });
  if (r.status === 401) throw new GraphAbgelaufen();
  if (!r.ok) throw new Error(`Gruppensuche: HTTP ${r.status}`);
  return antwortSchema.parse(await r.json()).value.map((g) => ({
    id: g.id,
    name: g.displayName ?? g.id,
    beschreibung: g.description ?? null,
  }));
}
