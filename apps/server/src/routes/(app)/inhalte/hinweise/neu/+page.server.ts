import { HINWEIS_TEXT_MAX, HINWEIS_TITEL_MAX } from '@infobildschirme/manifest';
import { error, fail, redirect } from '@sveltejs/kit';
import { z } from 'zod';
import { nurSchmal } from '#lib/server/auth/rights.ts';
import { handelnd, mitHinweisKontext, requireRight } from '#lib/server/guard.ts';
import {
  endeTexte,
  hinweisAnlegen,
  hinweisLaden,
  hinweisOrte,
  hinweisPruefen,
  neueWerte,
  ortsDatum,
  SYMBOL_NAME,
  vorlageLaden,
  werteVon,
} from '#lib/server/hinweise.ts';
import { InhaltFehler } from '#lib/server/inhalte.ts';
import { clientIp } from '#lib/server/request.ts';
import type { Actions, PageServerLoad } from './$types';

// Write a note: from a template (?vorlage=), again from an ended one (?von=) or own text.
export const load: PageServerLoad = async ({ locals, url }) => {
  const a = requireRight(locals, 'hinweise');
  const id = (name: string) => {
    const v = url.searchParams.get(name);
    if (v === null) return null;
    if (!z.uuid().safeParse(v).success) error(404, 'Diese Textvorlage gibt es nicht.');
    return v;
  };
  const vorlageId = id('vorlage');
  const vonId = id('von');
  const jetzt = new Date();
  const { bereiche, vorlage, von } = await mitHinweisKontext(a, async (c) => ({
    bereiche: await hinweisOrte(c),
    vorlage: vorlageId ? await vorlageLaden(c, vorlageId) : null,
    von: vonId ? await hinweisLaden(c, vonId, jetzt) : null,
  }));
  if (vorlageId && !vorlage) error(404, 'Diese Textvorlage gibt es nicht.');
  if (vonId && !von) error(404, 'Diesen Hinweis gibt es nicht mehr.');
  const alle = bereiche.flatMap((b) => b.gruppen);
  // With a template only the groups of its area; with a single place it is chosen already.
  const passend = vorlage ? bereiche.filter((b) => b.id === vorlage.bereich_id) : bereiche;
  const einziger = passend.flatMap((b) => b.gruppen);
  const werte = von
    ? { ...werteVon(von, jetzt), start: 'sofort', ende: 'heute', bis_datum: '' }
    : neueWerte(vorlage, einziger.length === 1 ? [einziger[0]!.id] : [], jetzt);
  return {
    bereiche: passend,
    keineOrte: alle.length === 0,
    vorlage: vorlage?.titel ?? null,
    werte,
    endeTexte: endeTexte(jetzt),
    heute: ortsDatum(jetzt).datum,
    symbole: SYMBOL_NAME,
    titelMax: HINWEIS_TITEL_MAX,
    textMax: HINWEIS_TEXT_MAX,
    nurSchmal: nurSchmal(a.zugriff) !== null,
  };
};

export const actions: Actions = {
  default: async (event) => {
    const a = requireRight(event.locals, 'hinweise');
    const jetzt = new Date();
    const r = hinweisPruefen(await event.request.formData(), jetzt);
    if (!r.ok) return fail(400, { feld: r.feld, fehler: r.fehler });
    try {
      await mitHinweisKontext(a, (c) => hinweisAnlegen(c, r.hinweis, handelnd(a), clientIp(event)));
    } catch (err) {
      if (err instanceof InhaltFehler) return fail(400, { feld: null, fehler: err.message });
      throw err;
    }
    redirect(
      303,
      `/inhalte/hinweise?gespeichert=${r.hinweis.ab.getTime() > jetzt.getTime() ? 'geplant' : 'neu'}`,
    );
  },
};
