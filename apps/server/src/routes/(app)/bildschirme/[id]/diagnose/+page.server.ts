import { error, fail } from '@sveltejs/kit';
import { z } from 'zod';
import { TEMPERATUR_GRENZE_C, SIGNAL_GRENZE_DBM } from '#lib/server/bildschirm-status.ts';
import { getBildschirm, listBefehle, sendBefehl } from '#lib/server/bildschirme.ts';
import { diagnoseKopf, ereignisse, messwertVerlauf } from '#lib/server/flotte.ts';
import { BEFEHLE } from '#lib/server/gateway/protocol.ts';
import { handelnd, mitKontext, requireRight, type Angemeldet } from '#lib/server/guard.ts';
import { clientIp } from '#lib/server/request.ts';
import { MONTAGEN, montageVon } from '#lib/montage.ts';
import { luecken } from '#lib/verlauf.ts';
import type { Actions, PageServerLoad } from './$types';

const REITER = ['system', 'netzwerk', 'wiedergabe', 'ereignisse'] as const;
const STUNDEN = 24;
/** Automatic renewal starts 30 days before expiry (spec 6.1). */
const ERNEUERUNG_TAGE = 30;

async function laden(a: Angemeldet, id: string) {
  if (!z.uuid().safeParse(id).success) error(404, 'Diesen Bildschirm gibt es nicht.');
  const b = await mitKontext(a, (c) => getBildschirm(c, id));
  if (!b) error(404, 'Diesen Bildschirm gibt es nicht.');
  return b;
}

// Diagnose of one player (spec 6.4): only the IT.
export const load: PageServerLoad = async ({ locals, params, url }) => {
  const a = requireRight(locals, 'verwaltung');
  const b = await laden(a, params.id);
  const now = Date.now();
  const { kopf, verlauf, log, befehle, image } = await mitKontext(a, async (c) => ({
    kopf: await diagnoseKopf(c, b.id, now),
    verlauf: await messwertVerlauf(c, b.id, STUNDEN),
    log: await ereignisse(c, b.id),
    befehle: await listBefehle(c, b.id, 5),
    image: b.player_id
      ? ((
          await c.query<{ image: string | null }>('SELECT image FROM player WHERE id = $1', [
            b.player_id,
          ])
        ).rows[0]?.image ?? null)
      : null,
  }));
  if (!kopf) error(404, 'Diesen Bildschirm gibt es nicht.');
  const reiterWert = url.searchParams.get('reiter');
  const reiter = (REITER as readonly string[]).includes(reiterWert ?? '')
    ? (reiterWert as (typeof REITER)[number])
    : 'system';

  const bis = new Date(now);
  const von = new Date(now - STUNDEN * 3600_000);
  // Periods without a heartbeat in the last 24 hours as events (newest first, with the log).
  const pausen = luecken(
    verlauf.map((v) => v.zeit),
    bis,
  ).map((l) => ({
    zeit: l.bis,
    art: 'Verbindung',
    text:
      l.bis === bis
        ? `Keine Meldung vom Player seit ${uhrzeit(l.von)}`
        : `Keine Meldung vom Player zwischen ${uhrzeit(l.von)} und ${uhrzeit(l.bis)}`,
    wer: null,
    fehler: true,
  }));
  const alle = [...log, ...pausen].sort((x, y) => y.zeit.getTime() - x.zeit.getTime());

  return {
    reiter,
    zeile: kopf.zeile,
    darfSteuern: !!b.player_id,
    system: {
      image,
      aufloesung: b.aufloesung.replace('x', ' × '),
      montage: MONTAGEN[montageVon(b.ausrichtung, b.drehung)].text,
    },
    netz: {
      gueltigBis: b.zertifikat_gueltig_bis,
      erneuerungAb: b.zertifikat_gueltig_bis
        ? new Date(b.zertifikat_gueltig_bis.getTime() - ERNEUERUNG_TAGE * 864e5)
        : null,
      kennung: b.geraetekennung ? `${b.geraetekennung.slice(0, 12)}…` : null,
      gekoppeltAm: b.gekoppelt_am,
      ...kopf.netz,
    },
    wiedergabe: {
      manifestServer: kopf.manifestVersion,
      manifestPlayer: kopf.playerManifest,
      updateVersion: kopf.updateVersion,
      updateZustand: kopf.updateZustand,
      ...kopf.wiedergabe,
    },
    verlauf: {
      von,
      bis,
      punkte: verlauf.map((v) => ({
        zeit: v.zeit,
        temperatur: v.temperatur_c,
        speicher: v.speicher_belegt_prozent,
        signal: v.signal_dbm,
        latenz: v.latenz_ms,
      })),
      temperaturGrenze: TEMPERATUR_GRENZE_C,
      signalGrenze: SIGNAL_GRENZE_DBM,
    },
    ereignisse: alle.slice(0, 50),
    befehle,
  };
};

const uhrzeitFmt = new Intl.DateTimeFormat('de-DE', {
  hour: '2-digit',
  minute: '2-digit',
  timeZone: 'Europe/Berlin',
});
function uhrzeit(d: Date): string {
  return uhrzeitFmt.format(d);
}

export const actions: Actions = {
  befehl: async (event) => {
    const a = requireRight(event.locals, 'verwaltung');
    const b = await laden(a, event.params.id);
    const art = z.enum(BEFEHLE).safeParse((await event.request.formData()).get('befehl'));
    if (!art.success) return fail(400, { fehler: 'Unbekannter Befehl.' });
    if (!b.player_id) return fail(400, { fehler: 'Dieser Bildschirm hat kein aktives Gerät.' });
    await mitKontext(a, (c) => sendBefehl(c, b, art.data, handelnd(a), clientIp(event)));
    return { toast: 'Befehl gesendet.' };
  },
};
