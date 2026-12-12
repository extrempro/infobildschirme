import { error, fail } from '@sveltejs/kit';
import { z } from 'zod';
import {
  bildschirmStatus,
  STATUS_TEXT,
  TEMPERATUR_GRENZE_C,
} from '#lib/server/bildschirm-status.ts';
import {
  getBildschirm,
  kuerzel,
  listBildschirme,
  listGruppenMitAnzahl,
  sendBefehl,
} from '#lib/server/bildschirme.ts';
import { darf, darfSteuern } from '#lib/server/auth/rights.ts';
import { netzAus, wiedergabeAus } from '#lib/server/flotte.ts';
import { STEUER_BEFEHLE } from '#lib/server/gateway/protocol.ts';
import { handelnd, mitKontext, requireRight } from '#lib/server/guard.ts';
import { clientIp } from '#lib/server/request.ts';
import { agentVersion } from '#lib/server/update/seite.ts';
import { playerWebPfad } from '#lib/server/vorschau.ts';
import { tagesVerlauf } from '@infobildschirme/schedule';
import {
  fenster,
  gruppenPlan,
  jetztDanach,
  wochenTag,
  ZEITZONE,
} from '#lib/server/zeitplan-ansicht.ts';
import { ortsMitternacht } from '@infobildschirme/schedule';
import type { Actions, PageServerLoad } from './$types';

/** Automatic renewal starts 30 days before expiry (spec 6.1). */
const ERNEUERUNG_TAGE = 30;
const uuid = z.uuid();

const zahl = (v: unknown): number | null =>
  typeof v === 'number' && Number.isFinite(v) ? v : null;

// List with side panel and wall (design „Bildschirme“): all screens of the context.
export const load: PageServerLoad = async ({ locals, url }) => {
  const a = requireRight(locals, 'bildschirme');
  const g = url.searchParams.get('gruppe');
  const gruppe = g && uuid.safeParse(g).success ? g : null;
  const ansicht = url.searchParams.get('ansicht') === 'wand' ? 'wand' : 'liste';
  const s = url.searchParams.get('sel');
  const gewaehlt = s && uuid.safeParse(s).success ? s : null;
  const verwaltung = darf(a.zugriff, 'verwaltung');
  return mitKontext(a, async (c) => {
    const gruppen = await listGruppenMitAnzahl(c);
    const liste = await listBildschirme(c, gruppe);
    // Live preview needs a manifest (RLS: only screens of the context).
    const mitManifest = new Set(
      (await c.query<{ id: string }>('SELECT bildschirm_id AS id FROM manifeste')).rows.map(
        (r) => r.id,
      ),
    );
    const jetzt = Date.now();
    // what the schedule of each group says now and next (list for the editors, from 0.68.0)
    const { heute } = fenster();
    const minute = Math.floor((jetzt - ortsMitternacht(heute, ZEITZONE).getTime()) / 60_000);
    const plaene = new Map<
      string,
      {
        eintraege: number;
        jetzt: { ebene: string; text: string; bis: string } | null;
        danach: { ebene: string; text: string; ab: string } | null;
      }
    >();
    for (const id of new Set(liste.map((b) => b.gruppe_id))) {
      const gp = await gruppenPlan(c, id, heute, heute);
      if (!gp) continue;
      const jd = jetztDanach(gp, wochenTag(gp, tagesVerlauf(gp.plan, heute)), minute);
      plaene.set(id, { eintraege: gp.eintraege.length, jetzt: jd.jetzt, danach: jd.danach });
    }
    const bildschirme = liste.map((b) => {
      const st = bildschirmStatus(
        { letzterHeartbeat: b.letzter_heartbeat, messwerte: b.messwerte, gesperrt: b.gesperrt },
        jetzt,
      );
      const m = (b.messwerte ?? {}) as Record<string, unknown>;
      const w = wiedergabeAus(m);
      const netz = netzAus(m);
      const signal = zahl(m.signal_dbm);
      const temperatur = zahl(m.temperatur_c);
      const d = (m.display && typeof m.display === 'object' ? m.display : {}) as Record<
        string,
        unknown
      >;
      const meldet = st.status === 'online' || st.status === 'warnung';
      return {
        id: b.id,
        kuerzel: kuerzel(b.nummer),
        name: b.name,
        gruppe: b.gruppe,
        standort: b.standort,
        ausrichtung: b.ausrichtung,
        aufloesung: b.aufloesung.replace('x', ' × '),
        status: st.status,
        statusText: STATUS_TEXT[st.status],
        gruende: st.gruende,
        // What the UI reported last; offline it is the last state („Letzter Stand“).
        laeuft: w.playlist ?? w.zustand,
        gruppeId: b.gruppe_id,
        /** Raw state of the UI (playlist, wegweiser, rueckfall, aus, notfall, koppeln). */
        zustand:
          m.wiedergabe && typeof m.wiedergabe === 'object'
            ? String((m.wiedergabe as Record<string, unknown>).zustand ?? '')
            : '',
        folie:
          w.playlist && w.folie !== null && w.folien ? `Folie ${w.folie} von ${w.folien}` : null,
        notfall: meldet && w.zustand === 'Notfall-Meldung',
        meldet,
        temperatur,
        heiss: temperatur !== null && temperatur > TEMPERATUR_GRENZE_C,
        verbindung:
          netz.art === 'WLAN' && signal !== null
            ? `WLAN · ${signal.toLocaleString('de-DE')} dBm`
            : netz.art,
        speicher: zahl(m.speicher_belegt_prozent),
        letzteMeldung: b.letzter_heartbeat,
        version: agentVersion(b.version),
        aktiv: b.player_id !== null,
        manifest: mitManifest.has(b.id),
        darfSteuern: b.player_id !== null && darfSteuern(a.zugriff, b),
        display: {
          steuerbar: verwaltung && b.player_id !== null && d.steuerbar === true,
          aus: d.aus === true,
        },
        zertifikat: b.player_id
          ? {
              gueltigBis: b.zertifikat_gueltig_bis,
              erneuerungAb: b.zertifikat_gueltig_bis
                ? new Date(b.zertifikat_gueltig_bis.getTime() - ERNEUERUNG_TAGE * 864e5)
                : null,
              gekoppeltAm: b.gekoppelt_am,
            }
          : null,
      };
    });
    return {
      darfZeitplan: darf(a.zugriff, 'inhalte'),
      plaene: Object.fromEntries(plaene),
      darfKoppeln: verwaltung,
      darfDiagnose: verwaltung,
      vorschau: playerWebPfad() !== null,
      gruppe,
      ansicht,
      gewaehlt: bildschirme.some((b) => b.id === gewaehlt)
        ? gewaehlt
        : (bildschirme[0]?.id ?? null),
      gruppen: gruppen
        .filter((x) => x.bildschirme > 0)
        .map((x) => ({ id: x.id, name: x.name, anzahl: x.bildschirme })),
      bildschirme,
    };
  });
};

export const actions: Actions = {
  // Commands from the side panel: reload and restart with the control right (as on the screen
  // page), display off/on only for the IT (as in the diagnosis).
  befehl: async (event) => {
    const a = requireRight(event.locals, 'bildschirme');
    const f = await event.request.formData();
    const id = uuid.safeParse(f.get('bildschirm'));
    if (!id.success) error(404, 'Diesen Bildschirm gibt es nicht.');
    const b = await mitKontext(a, (c) => getBildschirm(c, id.data));
    if (!b) error(404, 'Diesen Bildschirm gibt es nicht.');
    const art = z.enum([...STEUER_BEFEHLE, 'display_aus', 'display_an']).safeParse(f.get('befehl'));
    if (!art.success) return fail(400, { fehler: 'Unbekannter Befehl.' });
    const display = art.data === 'display_aus' || art.data === 'display_an';
    if (display ? !darf(a.zugriff, 'verwaltung') : !darfSteuern(a.zugriff, b)) {
      error(403, 'Dafür fehlt dir die Berechtigung.');
    }
    if (!b.player_id) return fail(400, { fehler: 'Dieser Bildschirm hat kein aktives Gerät.' });
    await mitKontext(a, (c) => sendBefehl(c, b, art.data, handelnd(a), clientIp(event)));
    return { toast: `Befehl an ${b.name} gesendet.` };
  },
};
