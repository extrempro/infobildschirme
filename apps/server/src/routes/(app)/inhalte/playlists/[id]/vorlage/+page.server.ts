// Template slide of a playlist (spec 7.4): new (?art=fokus|auswahl|heute) or edit (?folie=<id>).
import { error, fail, redirect } from '@sveltejs/kit';
import { z } from 'zod';
import { handelnd, mitInhaltsKontext, requireRight } from '#lib/server/guard.ts';
import {
  addVorlage,
  getPlaylist,
  getVorlage,
  InhaltFehler,
  playlistKuerzel,
  updateVorlage,
} from '#lib/server/inhalte.ts';
import { clientIp } from '#lib/server/request.ts';
import {
  produktionenFuerVorlage,
  sparten,
  spielstaetten,
  termineJeOrt,
} from '#lib/server/spielplan/lesen.ts';
import {
  AUSWAHL_MAX,
  AUSWAHL_TAGE,
  ausFormular,
  formularWerte,
  VORLAGEN,
  type VorlageArt,
} from '#lib/server/vorlagen.ts';
import type { Actions, PageServerLoad } from './$types';

function playlistId(params: { id: string }): string {
  if (!z.uuid().safeParse(params.id).success) error(404, 'Diese Playlist gibt es nicht.');
  return params.id;
}

function folieId(url: URL): string | null {
  const f = url.searchParams.get('folie');
  if (f === null) return null;
  if (!z.uuid().safeParse(f).success) error(404, 'Diese Folie gibt es nicht.');
  return f;
}

function neueArt(url: URL): VorlageArt {
  const art = url.searchParams.get('art');
  if (art !== 'fokus' && art !== 'auswahl' && art !== 'monat') {
    error(404, 'Diese Vorlage gibt es nicht.');
  }
  return art;
}

function vorbelegt<T extends { produktion: string }>(
  werte: T,
  art: VorlageArt,
  neu: boolean,
  url: URL,
  produktionen: { id: string }[],
): T {
  const p = url.searchParams.get('produktion');
  if (!neu || art !== 'fokus' || !p || !produktionen.some((x) => x.id === p)) return werte;
  return { ...werte, produktion: p };
}

export const load: PageServerLoad = async ({ locals, params, url }) => {
  const a = requireRight(locals, 'inhalte');
  const id = playlistId(params);
  const folie = folieId(url);
  const d = await mitInhaltsKontext(a, async (c) => ({
    p: await getPlaylist(c, id),
    v: folie ? await getVorlage(c, id, folie) : null,
    produktionen: await produktionenFuerVorlage(c),
    spielstaetten: await spielstaetten(c),
    sparten: await sparten(c),
    jeOrt: await termineJeOrt(c),
  }));
  if (!d.p) error(404, 'Diese Playlist gibt es nicht.');
  if (folie && !d.v) error(404, 'Diese Folie gibt es nicht.');
  if (d.v?.vorlage === 'zabbix') redirect(307, `/inhalte/playlists/${id}/zabbix?folie=${folie}`);
  const art: VorlageArt = d.v ? d.v.vorlage : neueArt(url);
  return {
    playlist: { id: d.p.id, name: d.p.name, kuerzel: playlistKuerzel(d.p.nummer) },
    folie,
    art,
    name: VORLAGEN[art],
    // From the overview („Neu in der API“): new focus slide with the production chosen.
    werte: vorbelegt(formularWerte(art, d.v?.einstellungen), art, !d.v, url, d.produktionen),
    produktionen: d.produktionen,
    spielstaetten: d.spielstaetten,
    sparten: d.sparten,
    jeOrt: d.jeOrt,
    auswahlTage: AUSWAHL_TAGE,
    auswahlMax: AUSWAHL_MAX,
  };
};

export const actions: Actions = {
  default: async (event) => {
    const a = requireRight(event.locals, 'inhalte');
    const id = playlistId(event.params);
    const folie = folieId(event.url);
    const form = await event.request.formData();
    const art = z.enum(['fokus', 'auswahl', 'monat']).safeParse(form.get('art'));
    if (!art.success) error(400, 'Unbekannte Vorlage.');
    try {
      const e = ausFormular(art.data, form);
      await mitInhaltsKontext(a, async (c) => {
        if (folie) await updateVorlage(c, id, folie, e, handelnd(a), clientIp(event));
        else await addVorlage(c, id, e, handelnd(a), clientIp(event));
      });
    } catch (err) {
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
    redirect(303, `/inhalte/playlists/${id}?vorlage=${folie ? 'geaendert' : 'neu'}`);
  },
};
