import { error, fail, redirect } from '@sveltejs/kit';
import { z } from 'zod';
import { darf, darfSteuern } from '#lib/server/auth/rights.ts';
import { bildschirmStatus, STATUS_TEXT } from '#lib/server/bildschirm-status.ts';
import {
  BildschirmFehler,
  getBildschirm,
  kuerzel,
  listGruppenMitAnzahl,
  listBefehle,
  lockPlayer,
  retireBildschirm,
  setGruppe,
  sendBefehl,
  setMontage,
} from '#lib/server/bildschirme.ts';
import { MONTAGE_WERTE, montageVon } from '#lib/montage.ts';
import { STEUER_BEFEHLE } from '#lib/server/gateway/protocol.ts';
import { handelnd, mitKontext, requireRight, type Angemeldet } from '#lib/server/guard.ts';
import { clientIp } from '#lib/server/request.ts';
import type { Actions, PageServerLoad } from './$types';

const uuid = z.uuid();
/** Automatic renewal starts 30 days before expiry (spec 6.1). */
const ERNEUERUNG_TAGE = 30;

async function laden(a: Angemeldet, id: string) {
  if (!uuid.safeParse(id).success) error(404, 'Diesen Bildschirm gibt es nicht.');
  const b = await mitKontext(a, (c) => getBildschirm(c, id));
  if (!b) error(404, 'Diesen Bildschirm gibt es nicht.');
  return b;
}

export const load: PageServerLoad = async ({ locals, params }) => {
  const a = requireRight(locals, 'bildschirme');
  const b = await laden(a, params.id);
  const befehle = await mitKontext(a, (c) => listBefehle(c, b.id));
  const verwaltung = darf(a.zugriff, 'verwaltung');
  const gruppen = verwaltung ? await mitKontext(a, (c) => listGruppenMitAnzahl(c)) : [];
  const mehrereBereiche = new Set(gruppen.map((g) => g.bereich_id)).size > 1;
  const s = bildschirmStatus({
    letzterHeartbeat: b.letzter_heartbeat,
    messwerte: b.messwerte,
    gesperrt: b.gesperrt,
  });
  const m = b.messwerte as Record<string, unknown>;
  return {
    bildschirm: {
      id: b.id,
      kuerzel: kuerzel(b.nummer),
      name: b.name,
      gruppe: b.gruppe,
      gruppeId: b.gruppe_id,
      standort: b.standort,
      ausrichtung: b.ausrichtung,
      montage: montageVon(b.ausrichtung, b.drehung),
      aufloesung: b.aufloesung.replace('x', ' × '),
      letzteMeldung: b.letzter_heartbeat,
      status: s.status,
      statusText: STATUS_TEXT[s.status],
      gruende: s.gruende,
      temperatur: typeof m.temperatur_c === 'number' ? m.temperatur_c : null,
      speicher: typeof m.speicher_belegt_prozent === 'number' ? m.speicher_belegt_prozent : null,
      signal: typeof m.signal_dbm === 'number' ? m.signal_dbm : null,
      version: b.version,
      geraet: b.player_id
        ? {
            gueltigBis: b.zertifikat_gueltig_bis,
            erneuerungAb: b.zertifikat_gueltig_bis
              ? new Date(b.zertifikat_gueltig_bis.getTime() - ERNEUERUNG_TAGE * 864e5)
              : null,
            kennung: b.geraetekennung ? `${b.geraetekennung.slice(0, 12)}…` : null,
            gekoppeltAm: b.gekoppelt_am,
          }
        : null,
      gesperrt: b.gesperrt,
    },
    // Without a result after 60 s the gateway did not pick the command up.
    befehle: befehle.map((x) =>
      (x.status === 'offen' || x.status === 'gesendet') &&
      Date.now() - x.erstellt_am.getTime() > 60_000
        ? { ...x, status: 'nicht_zugestellt' as const, meldung: 'Keine Rückmeldung vom Gateway' }
        : x,
    ),
    darfSteuern: darfSteuern(a.zugriff, b) && !!b.player_id,
    darfSperren: darf(a.zugriff, 'verwaltung') && !!b.player_id,
    darfMontage: darf(a.zugriff, 'verwaltung'),
    darfAusmustern: darf(a.zugriff, 'verwaltung'),
    darfDiagnose: darf(a.zugriff, 'verwaltung'),
    // Groups to move the screen to (only the IT); with the area if there are several.
    gruppen: gruppen.map((g) => ({
      id: g.id,
      name: mehrereBereiche
        ? `${g.name} (${a.zugriff.bereiche.find((x) => x.id === g.bereich_id)?.name ?? ''})`
        : g.name,
    })),
  };
};

export const actions: Actions = {
  befehl: async (event) => {
    const a = requireRight(event.locals, 'bildschirme');
    const b = await laden(a, event.params.id);
    if (!darfSteuern(a.zugriff, b)) error(403, 'Dafür fehlt dir die Berechtigung.');
    const art = z.enum(STEUER_BEFEHLE).safeParse((await event.request.formData()).get('befehl'));
    if (!art.success) return fail(400, { fehler: 'Unbekannter Befehl.' });
    if (!b.player_id) return fail(400, { fehler: 'Dieser Bildschirm hat kein aktives Gerät.' });
    await mitKontext(a, (c) => sendBefehl(c, b, art.data, handelnd(a), clientIp(event)));
    return { toast: 'Befehl gesendet.' };
  },

  montage: async (event) => {
    const a = requireRight(event.locals, 'verwaltung');
    const b = await laden(a, event.params.id);
    const m = z.enum(MONTAGE_WERTE).safeParse((await event.request.formData()).get('montage'));
    if (!m.success) return fail(400, { fehler: 'Wähle, wie das Display hängt.' });
    try {
      await mitKontext(a, (c) => setMontage(c, b, m.data, handelnd(a), clientIp(event)));
    } catch (err) {
      if (err instanceof BildschirmFehler) return fail(400, { fehler: err.message });
      throw err;
    }
    return { toast: 'Gespeichert. Das Gerät dreht die Anzeige mit dem nächsten Manifest.' };
  },

  gruppe: async (event) => {
    const a = requireRight(event.locals, 'verwaltung');
    const b = await laden(a, event.params.id);
    const g = uuid.safeParse((await event.request.formData()).get('gruppe'));
    if (!g.success) return fail(400, { fehler: 'Wähle eine Gruppe.' });
    let name: string;
    try {
      name = await mitKontext(a, (c) => setGruppe(c, b, g.data, handelnd(a), clientIp(event)));
    } catch (err) {
      if (err instanceof BildschirmFehler) return fail(400, { fehler: err.message });
      throw err;
    }
    return {
      toast: `Gespeichert. Der Bildschirm zeigt mit dem nächsten Manifest die Zeitpläne von „${name}“.`,
    };
  },

  sperren: async (event) => {
    const a = requireRight(event.locals, 'verwaltung');
    const b = await laden(a, event.params.id);
    try {
      await mitKontext(a, (c) => lockPlayer(c, b, handelnd(a), clientIp(event)));
    } catch (err) {
      if (err instanceof BildschirmFehler) return fail(400, { fehler: err.message });
      throw err;
    }
    return { toast: 'Gerät gesperrt.' };
  },

  ausmustern: async (event) => {
    const a = requireRight(event.locals, 'verwaltung');
    const b = await laden(a, event.params.id);
    try {
      await mitKontext(a, (c) => retireBildschirm(c, b, handelnd(a), clientIp(event)));
    } catch (err) {
      if (err instanceof BildschirmFehler) return fail(400, { fehler: err.message });
      throw err;
    }
    redirect(303, '/bildschirme?ausgemustert');
  },
};
