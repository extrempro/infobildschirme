import { fail, redirect } from '@sveltejs/kit';
import { z } from 'zod';
import { notfallBeendenBereiche, notfallBereiche } from '#lib/server/auth/rights.ts';
import { handelnd, mitKontext, requireRight, type Angemeldet } from '#lib/server/guard.ts';
import {
  ausloesen,
  beenden,
  betroffen,
  listAktive,
  listTexte,
  MAX_TEXT,
  NotfallFehler,
  textPruefen,
  zielAuswahl,
  type Ziel,
} from '#lib/server/notfall.ts';
import { clientIp } from '#lib/server/request.ts';
import type { Actions, PageServerLoad } from './$types';

// Notfall (spec 10): trigger and end; the IT and the role „Notfall auslösen“.
export const load: PageServerLoad = async ({ locals, url }) => {
  const a = requireRight(locals, 'notfall');
  const bereiche = notfallBereiche(a.zugriff);
  const daten = await mitKontext(a, async (c) => ({
    aktive: await listAktive(c),
    texte: await listTexte(c),
    auswahl: await zielAuswahl(c, bereiche),
  }));
  return {
    ...daten,
    aktive: daten.aktive.map((n) => ({ ...n, darfBeenden: bereiche.includes(n.bereichId) })),
    maxText: MAX_TEXT,
    ausgeloest: url.searchParams.get('ausgeloest'),
    beendet: url.searchParams.has('beendet'),
  };
};

const eingabe = z.object({
  bereich: z.uuid(),
  ziel: z.enum(['bereich', 'standort', 'gruppe']),
  standort: z.string().optional(),
  gruppe: z.string().optional(),
  vorlage: z.string(),
  freitext: z.string().max(2000).optional(),
});

/** Reads the form: target, text (template or free text) – checked against the person's areas. */
async function lesen(a: Angemeldet, f: FormData) {
  const p = eingabe.safeParse({
    bereich: f.get('bereich'),
    ziel: f.get('ziel'),
    standort: f.get('standort') ?? undefined,
    gruppe: f.get('gruppe') ?? undefined,
    vorlage: f.get('vorlage') ?? '',
    freitext: f.get('freitext') ?? undefined,
  });
  if (!p.success) throw new NotfallFehler('Wähle Bereich, Ziel und Text.');
  if (!notfallBereiche(a.zugriff).includes(p.data.bereich)) {
    throw new NotfallFehler('In diesem Bereich darfst du keinen Notfall auslösen.');
  }
  const zielId =
    p.data.ziel === 'standort' ? p.data.standort : p.data.ziel === 'gruppe' ? p.data.gruppe : null;
  if (p.data.ziel !== 'bereich' && !z.uuid().safeParse(zielId).success) {
    throw new NotfallFehler(
      p.data.ziel === 'standort' ? 'Wähle einen Standort.' : 'Wähle eine Gruppe.',
    );
  }
  const ziel: Ziel = { bereichId: p.data.bereich, art: p.data.ziel, id: zielId ?? null };
  let text: string;
  if (p.data.vorlage === 'frei') {
    text = textPruefen(p.data.freitext ?? '');
  } else {
    if (!z.uuid().safeParse(p.data.vorlage).success) {
      throw new NotfallFehler('Wähle eine Vorlage oder „Eigener Text“.');
    }
    const t = await mitKontext(a, (c) => listTexte(c));
    const gewaehlt = t.find((x) => x.id === p.data.vorlage);
    if (!gewaehlt) throw new NotfallFehler('Diese Vorlage gibt es nicht mehr.');
    text = gewaehlt.text;
  }
  return { ziel, text, roh: p.data };
}

export const actions: Actions = {
  /** Step 1: shows text and the screens concerned before anything is sent. */
  pruefen: async (event) => {
    const a = requireRight(event.locals, 'notfall');
    const f = await event.request.formData();
    try {
      const { ziel, text, roh } = await lesen(a, f);
      const b = await mitKontext(a, (c) => betroffen(c, ziel));
      if (b.anzahl === 0)
        return fail(400, { fehler: 'Für dieses Ziel gibt es keine Bildschirme.' });
      return { vorschau: { text, ...b, eingabe: roh } };
    } catch (err) {
      if (err instanceof NotfallFehler) return fail(400, { fehler: err.message });
      throw err;
    }
  },

  ausloesen: async (event) => {
    const a = requireRight(event.locals, 'notfall');
    const f = await event.request.formData();
    let anzahl: number;
    try {
      const { ziel, text } = await lesen(a, f);
      anzahl = (await mitKontext(a, (c) => ausloesen(c, ziel, text, handelnd(a), clientIp(event))))
        .anzahl;
    } catch (err) {
      if (err instanceof NotfallFehler) return fail(400, { fehler: err.message });
      throw err;
    }
    redirect(303, `/notfall?ausgeloest=${anzahl}`);
  },

  beenden: async (event) => {
    const a = requireRight(event.locals, 'notfall');
    const id = z.uuid().safeParse((await event.request.formData()).get('id'));
    if (!id.success) return fail(400, { fehler: 'Unbekannter Notfall.' });
    try {
      await mitKontext(a, (c) =>
        beenden(c, id.data, notfallBeendenBereiche(a.zugriff), handelnd(a), clientIp(event)),
      );
    } catch (err) {
      if (err instanceof NotfallFehler) return fail(400, { fehler: err.message });
      throw err;
    }
    redirect(303, '/notfall?beendet');
  },
};
