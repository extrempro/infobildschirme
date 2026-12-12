import { error, fail, redirect } from '@sveltejs/kit';
import { istUhrzeit } from '@infobildschirme/schedule';
import { z } from 'zod';
import { spielstaetten } from '#lib/server/spielplan/lesen.ts';
import { orteAusFormular } from '#lib/server/zeitplan-formular.ts';
import { handelnd, mitInhaltsKontext, requireRight } from '#lib/server/guard.ts';
import {
  createEintraege,
  getPlaylist,
  InhaltFehler,
  listZeitplaene,
  type EintragOhneGruppe,
} from '#lib/server/inhalte.ts';
import { clientIp } from '#lib/server/request.ts';
import { tageAusFormular } from '#lib/tage.ts';
import type { Actions, PageServerLoad } from './$types';

// Playlist assistant, step 3 „Zuweisen“ (spec 7.2): one entry for several groups at once,
// every kind of entry, or none (draft).
function playlistId(params: { id: string }): string {
  if (!z.uuid().safeParse(params.id).success) error(404, 'Diese Playlist gibt es nicht.');
  return params.id;
}

export const load: PageServerLoad = async ({ locals, params }) => {
  const a = requireRight(locals, 'inhalte');
  const id = playlistId(params);
  const { p, gruppen, orte } = await mitInhaltsKontext(a, async (c) => ({
    p: await getPlaylist(c, id),
    gruppen: await listZeitplaene(c),
    orte: await spielstaetten(c),
  }));
  if (!p) error(404, 'Diese Playlist gibt es nicht.');
  return {
    playlist: { id: p.id, name: p.name, ausrichtung: p.ausrichtung, eintraege: p.eintraege },
    gruppen: gruppen
      .filter((g) => g.bereich_id === p.bereich_id)
      .map((g) => ({
        id: g.id,
        name: g.name,
        bildschirme: g.bildschirmNamen,
      })),
    orte,
  };
};

export const actions: Actions = {
  default: async (event) => {
    const a = requireRight(event.locals, 'inhalte');
    const id = playlistId(event.params);
    const form = await event.request.formData();
    const art = String(form.get('art') ?? 'fest');
    const gruppen = form.getAll('gruppe').map(String);
    const werte = {
      art,
      gruppen,
      von: String(form.get('von') ?? ''),
      bis: String(form.get('bis') ?? ''),
      datum: String(form.get('datum') ?? ''),
      tage_wahl: String(form.get('tage_wahl') ?? 'taeglich'),
      tage: form.getAll('tag').map(Number),
      spielstaetten: orteAusFormular(form),
    };
    const falsch = (feld: string, fehler: string) => fail(400, { werte, feld, fehler });
    if (gruppen.length === 0) return falsch('gruppe', 'Wähle mindestens eine Gruppe.');
    if (gruppen.some((g) => !z.uuid().safeParse(g).success)) {
      return falsch('gruppe', 'Diese Gruppe gibt es nicht.');
    }
    let eintrag: EintragOhneGruppe;
    if (art === 'sonder') {
      if (!z.iso.date().safeParse(werte.datum).success) {
        return falsch('datum', 'Gib das Datum ein, z. B. 24.12.');
      }
      if (!istUhrzeit(werte.von)) return falsch('von', 'Gib den Beginn als Uhrzeit ein.');
      if (!istUhrzeit(werte.bis)) return falsch('bis', 'Gib das Ende als Uhrzeit ein.');
      eintrag = { playlistId: id, art, datum: werte.datum, von: werte.von, bis: werte.bis };
    } else if (art === 'spielplan' || art === 'fest') {
      const tage = tageAusFormular(form);
      if ('fehler' in tage) return falsch('tage', tage.fehler);
      if (art === 'spielplan') {
        if (werte.spielstaetten.length === 0) {
          return falsch('spielstaette', 'Wähle mindestens eine Spielstätte.');
        }
        eintrag = { playlistId: id, art, tage, spielstaetten: werte.spielstaetten };
      } else {
        if (!istUhrzeit(werte.von)) return falsch('von', 'Gib den Beginn als Uhrzeit ein.');
        if (!istUhrzeit(werte.bis)) return falsch('bis', 'Gib das Ende als Uhrzeit ein.');
        eintrag = { playlistId: id, art, tage, von: werte.von, bis: werte.bis };
      }
    } else {
      return falsch('art', 'Wähle, wann der Eintrag läuft.');
    }
    let anzahl: number;
    let warnungen: string[];
    try {
      ({ anzahl, warnungen } = await mitInhaltsKontext(a, (c) =>
        createEintraege(c, gruppen, eintrag, handelnd(a), clientIp(event)),
      ));
    } catch (err) {
      if (err instanceof InhaltFehler) return falsch('', err.message);
      throw err;
    }
    const q = new URLSearchParams({ zugewiesen: String(anzahl) });
    if (warnungen.length > 0) q.set('warnungen', String(warnungen.length));
    redirect(303, `/inhalte/playlists/${id}/pruefen?${q}`);
  },
};
