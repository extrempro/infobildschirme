// Zabbix slide of a playlist (spec 8.3, 0.113.0): new or edit (?folie=<id>). Only sources of the
// playlist's area are offered; the database holds both in the same area (foreign key).
import { error, fail, redirect } from '@sveltejs/kit';
import { z } from 'zod';
import {
  kartenHosts,
  katalogGruppen,
  katalogHosts,
  katalogTunnel,
  katalogItems,
  zabbixQuellen,
} from '#lib/server/datenquellen.ts';
import { KARTE_KNOTEN_MAX } from '@infobildschirme/manifest';
import {
  ZABBIX_GRUPPEN_MAX,
  ZABBIX_ITEMS_MAX,
  ZABBIX_ZEITRAEUME,
  ZABBIX_ZEITRAUM_TEXT,
} from '@infobildschirme/manifest';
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
import {
  jsonLesen,
  ZABBIX_NAMEN,
  zabbixAusFormular,
  type ZabbixAnsicht,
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

export const load: PageServerLoad = async ({ locals, params, url }) => {
  const a = requireRight(locals, 'inhalte');
  const id = playlistId(params);
  const folie = folieId(url);
  const d = await mitInhaltsKontext(a, async (c) => {
    const p = await getPlaylist(c, id);
    const f = folie ? await getZabbixFolie(c, id, folie) : null;
    const quellen = p ? await zabbixQuellen(c, p.bereich_id) : [];
    const quelle = f?.quelle ?? (quellen.length === 1 ? quellen[0]!.id : '');
    return {
      p,
      f,
      quellen,
      quelle,
      hosts: quelle ? await katalogHosts(c, quelle) : [],
      kartenHosts: quelle ? await kartenHosts(c, quelle) : [],
      gruppen: quelle ? await katalogGruppen(c, quelle) : [],
      tunnel: quelle ? await katalogTunnel(c, quelle) : [],
      bilder: p
        ? (
            await c.query<{ id: string; name: string; quer: boolean; hoch: boolean }>(
              `SELECT m.id, m.name,
                      EXISTS (SELECT 1 FROM medien_varianten v WHERE v.medium_id = m.id AND v.art = 'quer') AS quer,
                      EXISTS (SELECT 1 FROM medien_varianten v WHERE v.medium_id = m.id AND v.art = 'hoch') AS hoch
                 FROM medien m
                WHERE m.bereich_id = $1 AND m.art = 'bild' AND m.status = 'fertig'
                ORDER BY m.name LIMIT 500`,
              [p.bereich_id],
            )
          ).rows
        : [],
      gewaehlt: f?.items.length ? await katalogItems(c, f.quelle, { ids: f.items }) : [],
    };
  });
  if (!d.p) error(404, 'Diese Playlist gibt es nicht.');
  if (folie && !d.f) error(404, 'Diese Folie gibt es nicht.');
  const gesucht = url.searchParams.get('ansicht');
  const ansicht: ZabbixAnsicht =
    d.f?.ansicht ??
    (gesucht && gesucht in ZABBIX_NAMEN ? (gesucht as ZabbixAnsicht) : 'uebersicht');
  // chosen values in their order; ones Zabbix no longer has are named, not dropped silently
  const gewaehlt = (d.f?.items ?? []).map(
    (i) => d.gewaehlt.find((g) => g.itemid === i) ?? { itemid: i, host: '', name: '', einheit: '' },
  );
  return {
    playlist: { id: d.p.id, name: d.p.name, kuerzel: playlistKuerzel(d.p.nummer) },
    folie,
    ansicht,
    name: ZABBIX_NAMEN[ansicht],
    quellen: d.quellen,
    hosts: d.hosts,
    zeitraeume: ZABBIX_ZEITRAEUME.map((z) => ({ wert: z, text: ZABBIX_ZEITRAUM_TEXT[z] })),
    itemsMax: ZABBIX_ITEMS_MAX,
    kartenHosts: d.kartenHosts,
    gruppen: d.gruppen,
    tunnel: d.tunnel,
    gruppenMax: ZABBIX_GRUPPEN_MAX,
    bilder: d.bilder,
    knotenMax: KARTE_KNOTEN_MAX,
    karte: d.f?.karte ?? {
      format: d.p.ausrichtung === 'hoch' ? ('hoch' as const) : ('quer' as const),
      hintergrund: null,
      knoten: [],
      verbindungen: [],
    },
    werte: {
      quelle: d.quelle,
      titel: d.f?.titel ?? '',
      zeitraum: d.f?.zeitraum ?? '24h',
      items: gewaehlt,
      gruppen: d.f?.gruppen ?? [],
      zuordnung: d.f?.zuordnung ?? [],
    },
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
      gruppen: form.getAll('gruppe').map(String),
    };
    const feldVon = (pfad: PropertyKey | undefined) =>
      pfad === 'items' ? 'werte' : String(pfad ?? '');
    const karte = jsonLesen(form.get('karte'));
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
          karte,
          feld: feldVon(issue?.path[0]),
          fehler: issue?.message ?? 'Eingabe prüfen.',
        });
      }
      if (err instanceof InhaltFehler)
        return fail(400, {
          werte,
          karte,
          feld: err.message.includes('Bild')
            ? 'karte'
            : err.message.includes('Host-Gruppe')
              ? 'gruppen'
              : 'quelle',
          fehler: err.message,
        });
      throw err;
    }
    redirect(303, `/inhalte/playlists/${id}?vorlage=${folie ? 'geaendert' : 'neu'}`);
  },
};
