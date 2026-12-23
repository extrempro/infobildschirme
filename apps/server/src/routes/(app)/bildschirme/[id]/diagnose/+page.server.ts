import { error, fail } from '@sveltejs/kit';
import { z } from 'zod';
import { TEMPERATUR_GRENZE_C, SIGNAL_GRENZE_DBM } from '#lib/server/bildschirm-status.ts';
import { getBildschirm, listBefehle, sendBefehl } from '#lib/server/bildschirme.ts';
import {
  diagnoseKopf,
  ereignisse,
  letzteLogs,
  letzterScreenshot,
  logFilter,
  messwertVerlauf,
  PRIORITAET_TEXT,
  type LogFilter,
  UHR_GRENZE_S,
} from '#lib/server/flotte.ts';
import { BEFEHLE } from '#lib/server/gateway/protocol.ts';
import { handelnd, mitKontext, requireRight, type Angemeldet } from '#lib/server/guard.ts';
import { clientIp } from '#lib/server/request.ts';
import { MONTAGEN, montageVon } from '#lib/montage.ts';
import {
  imageVersion,
  mittelMax,
  prozessZeilen,
  selbsttestPunkte,
  versionAelter,
} from '#lib/diagnose.ts';
import { erreichbarkeit, luecken, verfuegbarkeit } from '#lib/verlauf.ts';
import type { Actions, PageServerLoad } from './$types';

const REITER = ['system', 'netzwerk', 'wiedergabe', 'ereignisse'] as const;
/** Filters of the events. */
const ARTEN = ['alle', 'fehler', 'befehle', 'verbindung'] as const;
type Art = (typeof ARTEN)[number];
/** Shown period of the curves (24 hours or 7 days; samples are kept 14 days). */
const ZEITRAEUME = { '24h': 24, '7t': 168 } as const;
type Zeitraum = keyof typeof ZEITRAEUME;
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
  const zeitraumWert = url.searchParams.get('zeitraum');
  const zeitraum: Zeitraum = zeitraumWert === '7t' ? '7t' : '24h';
  const STUNDEN = ZEITRAEUME[zeitraum];
  const { kopf, verlauf, log, befehle, image, screenshot, logs } = await mitKontext(
    a,
    async (c) => ({
      screenshot: await letzterScreenshot(c, b.id),
      logs: await letzteLogs(c, b.id),
      kopf: await diagnoseKopf(c, b.id, now),
      // 7 days always: reachability over 7 days and 24 hours comes from the same samples
      verlauf: await messwertVerlauf(c, b.id, ZEITRAEUME['7t']),
      log: await ereignisse(c, b.id),
      befehle: await listBefehle(c, b.id, 8),
      image: b.player_id
        ? ((
            await c.query<{ image: string | null }>('SELECT image FROM player WHERE id = $1', [
              b.player_id,
            ])
          ).rows[0]?.image ?? null)
        : null,
    }),
  );
  if (!kopf) error(404, 'Diesen Bildschirm gibt es nicht.');
  const reiterWert = url.searchParams.get('reiter');
  const reiter = (REITER as readonly string[]).includes(reiterWert ?? '')
    ? (reiterWert as (typeof REITER)[number])
    : 'system';

  const bis = new Date(now);
  const von = new Date(now - STUNDEN * 3600_000);
  const zeiten = verlauf.map((v) => v.zeit);
  // observed since pairing (the current device) at most
  const beobachtetAb = b.gekoppelt_am ?? bis;
  const ab = (stunden: number) =>
    new Date(Math.max(now - stunden * 3600_000, beobachtetAb.getTime()));
  const erreichbar = {
    tage7: verfuegbarkeit(zeiten, ab(168), bis),
    stunden24: verfuegbarkeit(zeiten, ab(24), bis),
    streifen: erreichbarkeit(
      zeiten,
      von,
      bis,
      zeitraum === '7t' ? 6 * 3600_000 : 3600_000,
      beobachtetAb,
    ),
  };
  const imZeitraum = verlauf.filter((v) => v.zeit >= von);
  // Periods without a heartbeat in the last 7 days as events (with the log, newest first).
  const pausen = luecken(zeiten, bis).map((l) => ({
    zeit: l.bis,
    art: 'Verbindung',
    text:
      l.bis === bis
        ? `Keine Meldung vom Player seit ${uhrzeit(l.von)}`
        : `Keine Meldung vom Player zwischen ${uhrzeit(l.von)} und ${uhrzeit(l.bis)}`,
    wer: null,
    fehler: true,
  }));
  const filterWert = url.searchParams.get('log');
  const filter: LogFilter =
    filterWert === 'warnungen' || filterWert === 'fehler' ? filterWert : 'alle';
  const alle = [...log, ...pausen].sort((x, y) => y.zeit.getTime() - x.zeit.getTime());
  const artWert = url.searchParams.get('art');
  const art: Art = (ARTEN as readonly string[]).includes(artWert ?? '') ? (artWert as Art) : 'alle';
  const gehoert = (x: Art, e: (typeof alle)[number]) =>
    x === 'alle' ||
    (x === 'fehler' && e.fehler) ||
    (x === 'befehle' && e.art === 'Befehl') ||
    (x === 'verbindung' && e.art === 'Verbindung');
  const anzahl = Object.fromEntries(
    ARTEN.map((x) => [x, alle.filter((e) => gehoert(x, e)).length]),
  ) as Record<Art, number>;
  // Network quality over the last 24 hours
  const tag = verlauf.filter((v) => v.zeit.getTime() >= now - 24 * 3600_000);
  const latenz24 = mittelMax(tag.map((v) => v.latenz_ms));
  const imageStand = imageVersion(image);
  const prozesse = befehle.find((x) => x.art === 'prozesse' && x.status === 'ok');
  const selbsttest = befehle.find(
    (x) => x.art === 'selbsttest' && (x.status === 'ok' || x.status === 'fehler'),
  );
  const displayPruefung = befehle.find(
    (x) => x.art === 'display_pruefen' && (x.status === 'ok' || x.status === 'fehler'),
  );

  return {
    reiter,
    zeile: kopf.zeile,
    darfSteuern: !!b.player_id,
    system: {
      image,
      imageVersion: imageStand,
      // The agent is older than the image it runs on: the image was built from an older state
      agentVeraltet: versionAelter(kopf.zeile.version, imageStand),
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
      latenz24,
    },
    wiedergabe: {
      manifestServer: kopf.manifestVersion,
      manifestPlayer: kopf.playerManifest,
      updateVersion: kopf.updateVersion,
      updateZustand: kopf.updateZustand,
      agentUpdateVersion: kopf.agentUpdateVersion,
      agentUpdateZustand: kopf.agentUpdateZustand,
      ...kopf.wiedergabe,
    },
    zeitraum,
    erreichbar,
    verlauf: {
      von,
      bis,
      punkte: imZeitraum.map((v) => ({
        zeit: v.zeit,
        temperatur: v.temperatur_c,
        speicher: v.speicher_belegt_prozent,
        signal: v.signal_dbm,
        latenz: v.latenz_ms,
        ram: v.ram_belegt_prozent,
        cpu: v.cpu_last_prozent,
        abbrueche: v.abbrueche_2h,
      })),
      temperaturGrenze: TEMPERATUR_GRENZE_C,
      uhrGrenze: UHR_GRENZE_S,
      signalGrenze: SIGNAL_GRENZE_DBM,
    },
    ereignisse: alle.filter((e) => gehoert(art, e)).slice(0, 50),
    art,
    anzahl,
    prozesse: prozesse
      ? { zeit: prozesse.erstellt_am, zeilen: prozessZeilen(prozesse.meldung) }
      : null,
    displayPruefung: displayPruefung
      ? { zeit: displayPruefung.erstellt_am, punkte: selbsttestPunkte(displayPruefung.meldung) }
      : null,
    selbsttest: selbsttest
      ? { zeit: selbsttest.erstellt_am, punkte: selbsttestPunkte(selbsttest.meldung) }
      : null,
    // Without a result after 60 s the gateway did not pick the command up (as on the detail page).
    befehle: befehle.map((x) =>
      (x.status === 'offen' || x.status === 'gesendet') &&
      Date.now() - x.erstellt_am.getTime() > 120_000
        ? { ...x, status: 'nicht_zugestellt' as const, meldung: 'Keine Rückmeldung vom Player' }
        : x,
    ),
    screenshot,
    logs: logs
      ? {
          id: logs.id,
          zeit: logs.zeit,
          anzahl: logs.zeilen.length,
          filter,
          // Newest first, at most 500 on the page; the download has everything.
          zeilen: logFilter(logs.zeilen, filter)
            .reverse()
            .slice(0, 500)
            .map((z) => ({ ...z, stufe: PRIORITAET_TEXT[z.p] ?? String(z.p) })),
        }
      : null,
  };
};

const uhrzeitFmt = new Intl.DateTimeFormat('de-DE', {
  hour: '2-digit',
  minute: '2-digit',
  timeZone: 'Europe/Berlin',
});
const tagFmt = new Intl.DateTimeFormat('sv-SE', { timeZone: 'Europe/Berlin' });
const datumFmt = new Intl.DateTimeFormat('de-DE', {
  day: 'numeric',
  month: 'numeric',
  timeZone: 'Europe/Berlin',
});
/** „14:05“ today, „10.12. 14:05“ on an earlier day (the gaps reach back 7 days). */
function uhrzeit(d: Date): string {
  return tagFmt.format(d) === tagFmt.format(new Date())
    ? uhrzeitFmt.format(d)
    : `${datumFmt.format(d)} ${uhrzeitFmt.format(d)}`;
}

export const actions: Actions = {
  befehl: async (event) => {
    const a = requireRight(event.locals, 'verwaltung');
    const b = await laden(a, event.params.id);
    // „Update jetzt“ only under Verwaltung › Updates (with its check) or as a bulk action.
    const art = z
      .enum(BEFEHLE)
      .exclude(['update_jetzt', 'update_erneut'])
      .safeParse((await event.request.formData()).get('befehl'));
    if (!art.success) return fail(400, { fehler: 'Unbekannter Befehl.' });
    if (!b.player_id) return fail(400, { fehler: 'Dieser Bildschirm hat kein aktives Gerät.' });
    await mitKontext(a, (c) => sendBefehl(c, b, art.data, handelnd(a), clientIp(event)));
    return { toast: 'Befehl gesendet.' };
  },
};
