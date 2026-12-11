// Shared parts of the campaign pages: loading with 404 and turning errors into form answers.
import { error, fail } from '@sveltejs/kit';
import { z } from 'zod';
import { mitInhaltsKontext, requireRight, type Angemeldet } from './guard.ts';
import { InhaltFehler } from './inhalte.ts';
import { getKampagne, kampagnenKuerzel, type Kampagne } from './kampagnen.ts';

export function kampagnenId(params: { id: string }): string {
  if (!z.uuid().safeParse(params.id).success) error(404, 'Diese Kampagne gibt es nicht.');
  return params.id;
}

export async function kampagneLaden(
  locals: App.Locals,
  params: { id: string },
): Promise<{ a: Angemeldet; k: Kampagne }> {
  const a = requireRight(locals, 'inhalte');
  const k = await mitInhaltsKontext(a, (c) => getKampagne(c, kampagnenId(params)));
  if (!k) error(404, 'Diese Kampagne gibt es nicht.');
  return { a, k };
}

/** Head of every step: name and short code. */
export function kopf(k: Kampagne) {
  return {
    id: k.id,
    kuerzel: kampagnenKuerzel(k.nummer),
    titel: k.produktion ?? 'Produktion nicht mehr im Spielplan',
    status: k.status,
  };
}

/** Validation and content errors as form answer; everything else is thrown on. */
export function alsFormFehler(err: unknown) {
  if (err instanceof z.ZodError) {
    const issue = err.issues[0];
    return fail(400, {
      feld: String(issue?.path[0] ?? ''),
      fehler: issue?.message ?? 'Eingabe prüfen.',
    });
  }
  if (err instanceof InhaltFehler) return fail(400, { feld: '', fehler: err.message });
  throw err;
}
