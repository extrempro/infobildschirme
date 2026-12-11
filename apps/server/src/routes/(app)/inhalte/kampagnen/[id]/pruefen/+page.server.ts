import { fail, redirect } from '@sveltejs/kit';
import { z } from 'zod';
import { EINBLENDUNG_MAX, letzterTag } from '@infobildschirme/manifest';
import { handelnd, mitInhaltsKontext } from '#lib/server/guard.ts';
import { alsFormFehler, kampagneLaden, kopf } from '#lib/server/kampagnen-seite.ts';
import {
  beendenVonHand,
  entwurfLoeschen,
  HOCHFORMAT_TEXT,
  kampagnePruefen,
  pruefDaten,
  TAGESZEIT_TEXT,
  veroeffentlichen,
} from '#lib/server/kampagnen.ts';
import { clientIp } from '#lib/server/request.ts';
import type { Actions, PageServerLoad } from './$types';

// Step 5 (spec 7.5): summary, hints, distribution, publish; ending and deleting drafts.
export const load: PageServerLoad = async ({ locals, params }) => {
  const { a, k } = await kampagneLaden(locals, params);
  const d = await mitInhaltsKontext(a, async (c) => {
    const pd = await pruefDaten(c, k);
    const namen = await c.query<{ id: string; name: string }>(
      'SELECT id, name FROM medien WHERE id = ANY ($1::uuid[])',
      [[k.quer_medium_id, k.hoch_medium_id].filter((x): x is string => x !== null)],
    );
    const gruppen = await c.query<{ name: string }>(
      'SELECT name FROM gruppen WHERE id = ANY ($1::uuid[]) ORDER BY lower(name)',
      [k.gruppen],
    );
    return { pd, medien: new Map(namen.rows.map((r) => [r.id, r.name])), gruppen: gruppen.rows };
  });
  const name = (id: string | null) => (id ? (d.medien.get(id) ?? 'nicht mehr vorhanden') : null);
  return {
    kampagne: kopf(k),
    hinweise: kampagnePruefen(k, d.pd),
    zusammenfassung: {
      start: k.start,
      ende: k.ende,
      bis: letzterTag(k.ende, k.letzte_vorstellung, k.rechte_bis),
      quer: name(k.quer_medium_id),
      hochformat: HOCHFORMAT_TEXT[k.hochformat],
      hoch: name(k.hoch_medium_id),
      rechte: k.rechte_bis,
      einblendung:
        k.einblendung === 'text'
          ? `Eigener Text: „${k.einblendung_text ?? ''}“`
          : k.einblendung === 'termine'
            ? 'Aus den Termindaten'
            : 'Keine',
      kartenstatus: k.einblendung !== 'keine' && k.kartenstatus,
      gruppen: d.gruppen.map((g) => g.name),
      haeufigkeit: k.haeufigkeit,
      tageszeit: TAGESZEIT_TEXT[k.tageszeit],
    },
    verteilung: k.verteilung,
    aktiv_ab: k.aktiv_ab,
    max: EINBLENDUNG_MAX,
  };
};

export const actions: Actions = {
  veroeffentlichen: async (event) => {
    const { a, k } = await kampagneLaden(event.locals, event.params);
    const v = z
      .enum(['sofort', 'nacht'])
      .safeParse((await event.request.formData()).get('verteilung'));
    if (!v.success) return fail(400, { feld: 'verteilung', fehler: 'Wähle, wann verteilt wird.' });
    try {
      await mitInhaltsKontext(a, (c) =>
        veroeffentlichen(c, k.id, v.data, handelnd(a), clientIp(event)),
      );
    } catch (err) {
      return alsFormFehler(err);
    }
    return {
      toast: k.status === 'entwurf' ? 'Kampagne veröffentlicht.' : 'Kampagne aktualisiert.',
    };
  },
  beenden: async (event) => {
    const { a, k } = await kampagneLaden(event.locals, event.params);
    try {
      await mitInhaltsKontext(a, (c) => beendenVonHand(c, k.id, handelnd(a), clientIp(event)));
    } catch (err) {
      return alsFormFehler(err);
    }
    redirect(303, '/inhalte/kampagnen?beendet');
  },
  loeschen: async (event) => {
    const { a, k } = await kampagneLaden(event.locals, event.params);
    try {
      await mitInhaltsKontext(a, (c) => entwurfLoeschen(c, k.id, handelnd(a), clientIp(event)));
    } catch (err) {
      return alsFormFehler(err);
    }
    redirect(303, '/inhalte/kampagnen?geloescht');
  },
};
