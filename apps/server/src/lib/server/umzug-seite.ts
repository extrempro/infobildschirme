// Page side of moving and copying to another area (from 0.75.0): data for the card on the
// detail pages and the two actions. IT only (right „verwaltung“), checked here on the server.
import { fail, redirect, type RequestEvent } from '@sveltejs/kit';
import { z } from 'zod';
import { darf } from './auth/rights.ts';
import { handelnd, mitKontext, requireRight, type Angemeldet } from './guard.ts';
import { InhaltFehler } from './inhalte.ts';
import { clientIp } from './request.ts';
import {
  inBereichKopieren,
  inBereichVerschieben,
  umzugHindernisse,
  type UmzugArt,
} from './umzug.ts';

const PFAD: Record<UmzugArt, string> = {
  medium: '/inhalte/medien',
  seite: '/inhalte/seiten',
  playlist: '/inhalte/playlists',
  wegweiser: '/inhalte/wegweiser',
};

export interface UmzugDaten {
  bereiche: { id: string; name: string }[];
  hindernisse: string[];
}

/** Data for the card „In anderen Bereich“, null without the right. */
export async function umzugDaten(
  a: Angemeldet,
  art: UmzugArt,
  id: string,
  bereichId: string,
): Promise<UmzugDaten | null> {
  if (!darf(a.zugriff, 'verwaltung')) return null;
  const bereiche = a.zugriff.bereiche
    .filter((b) => b.id !== bereichId)
    .map((b) => ({ id: b.id, name: b.name }));
  if (bereiche.length === 0) return null;
  const hindernisse = await mitKontext(a, (c) => umzugHindernisse(c, art, id));
  return { bereiche, hindernisse };
}

/** Action for copying (`wie = 'kopieren'`) or moving; leads to the new object. */
export async function umzugAktion(
  event: RequestEvent,
  art: UmzugArt,
  id: string,
  wie: 'kopieren' | 'verschieben',
) {
  const a = requireRight(event.locals, 'verwaltung');
  const ziel = String((await event.request.formData()).get('ziel') ?? '');
  if (!z.uuid().safeParse(ziel).success || !a.zugriff.bereiche.some((b) => b.id === ziel)) {
    return fail(400, { form: 'umzug', feld: 'ziel', fehler: 'Wähle einen Bereich.' });
  }
  let neu: string;
  try {
    const r = await mitKontext(a, (c) =>
      (wie === 'kopieren' ? inBereichKopieren : inBereichVerschieben)(
        c,
        art,
        id,
        ziel,
        handelnd(a),
        clientIp(event),
      ),
    );
    neu = r.id;
  } catch (err) {
    if (err instanceof InhaltFehler) return fail(400, { form: 'umzug', fehler: err.message });
    throw err;
  }
  redirect(303, `${PFAD[art]}/${neu}?umzug=${wie === 'kopieren' ? 'kopiert' : 'verschoben'}`);
}
