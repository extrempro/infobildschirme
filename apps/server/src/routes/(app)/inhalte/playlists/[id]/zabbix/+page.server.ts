// Zabbix slide of a playlist (spec 8.3, 0.113.0): new or edit (?folie=<id>). Only sources of the
// playlist's area are offered; the database holds both in the same area (foreign key).
import { error, fail, redirect } from '@sveltejs/kit';
import { z } from 'zod';
import { zabbixQuellen } from '#lib/server/datenquellen.ts';
import { handelnd, mitInhaltsKontext, requireRight } from '#lib/server/guard.ts';
import {
  addVorlage,
  getPlaylist,
  getZabbixFolie,
  InhaltFehler,
  playlistKuerzel,
  updateVorlage,
} from '#lib/server/inhalte.ts';
import { clientIp } from '#lib/server/request.ts';
import { ZABBIX_VORLAGE, zabbixAusFormular } from '#lib/server/vorlagen.ts';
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

export const load: PageServerLoad = async ({ locals, params, url }) => {
  const a = requireRight(locals, 'inhalte');
  const id = playlistId(params);
  const folie = folieId(url);
  const d = await mitInhaltsKontext(a, async (c) => {
    const p = await getPlaylist(c, id);
    return {
      p,
      f: folie ? await getZabbixFolie(c, id, folie) : null,
      quellen: p ? await zabbixQuellen(c, p.bereich_id) : [],
    };
  });
  if (!d.p) error(404, 'Diese Playlist gibt es nicht.');
  if (folie && !d.f) error(404, 'Diese Folie gibt es nicht.');
  return {
    playlist: { id: d.p.id, name: d.p.name, kuerzel: playlistKuerzel(d.p.nummer) },
    folie,
    name: ZABBIX_VORLAGE,
    quellen: d.quellen,
    werte: d.f ?? { quelle: d.quellen.length === 1 ? d.quellen[0]!.id : '', titel: '' },
  };
};

export const actions: Actions = {
  default: async (event) => {
    const a = requireRight(event.locals, 'inhalte');
    const id = playlistId(event.params);
    const folie = folieId(event.url);
    const form = await event.request.formData();
    const werte = {
      quelle: String(form.get('quelle') ?? ''),
      titel: String(form.get('titel') ?? ''),
    };
    try {
      const e = zabbixAusFormular(form);
      await mitInhaltsKontext(a, async (c) => {
        if (folie) await updateVorlage(c, id, folie, e, handelnd(a), clientIp(event));
        else await addVorlage(c, id, e, handelnd(a), clientIp(event));
      });
    } catch (err) {
      if (err instanceof z.ZodError) {
        const issue = err.issues[0];
        return fail(400, {
          werte,
          feld: String(issue?.path[0] ?? ''),
          fehler: issue?.message ?? 'Eingabe prüfen.',
        });
      }
      if (err instanceof InhaltFehler)
        return fail(400, { werte, feld: 'quelle', fehler: err.message });
      throw err;
    }
    redirect(303, `/inhalte/playlists/${id}?vorlage=${folie ? 'geaendert' : 'neu'}`);
  },
};
