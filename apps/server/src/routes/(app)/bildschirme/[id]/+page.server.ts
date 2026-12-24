import { error, fail, redirect } from '@sveltejs/kit';
import { z } from 'zod';
import { darf, darfSteuern } from '#lib/server/auth/rights.ts';
import { bildschirmStatus, STATUS_TEXT } from '#lib/server/bildschirm-status.ts';
import {
  BILDSCHIRM_NAME_MAX,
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
  umbenennen,
  DISPLAY_EINGAENGE,
  setDisplayEingang,
  terminalVon,
} from '#lib/server/bildschirme.ts';
import { geraeteartText } from '#lib/bedienung.ts';
import { MONTAGE_WERTE, montageVon } from '#lib/montage.ts';
import { STEUER_BEFEHLE } from '#lib/server/gateway/protocol.ts';
import { serverCa } from '#lib/server/ca/instance.ts';
import {
  ERNEUERN_AB_TAGE,
  frisch,
  geraetTauschen,
  neuKoppeln,
  wartetAufNeuKoppeln,
  zertifikatStand,
} from '#lib/server/geraet.ts';
import { KopplungsFehler } from '#lib/server/kopplung.ts';
import { tauschLimit } from '#lib/server/ratelimit.ts';
import { settings, type CaSettings } from '#lib/server/settings.ts';
import { handelnd, mitKontext, requireRight, type Angemeldet } from '#lib/server/guard.ts';
import { clientIp } from '#lib/server/request.ts';
import { InhaltFehler } from '#lib/server/inhalte.ts';
import { setBildschirmWegweiser } from '#lib/server/wegweiser.ts';
import {
  addMitnutzung,
  listMitnutzung,
  mitnutzungSchema,
  MitnutzungFehler,
  moeglicheGaeste,
  removeMitnutzung,
  tageText,
} from '#lib/server/mitnutzung.ts';
import { tageAusFormular } from '#lib/tage.ts';
import type { Actions, PageServerLoad } from './$types';

const uuid = z.uuid();
const FRISCH_TEXT =
  'Dafür brauchst du eine frische Anmeldung (höchstens 15 Minuten alt). Melde dich neu an und bestätige dann.';

/** Pairing again and swapping: only the IT, with a CA and a fresh login (spec 6.1). */
function geraetPruefen(
  a: Angemeldet,
): { ca: CaSettings; fehler?: never } | { ca?: never; fehler: string } {
  const ca = settings().ca;
  if (!ca) return { fehler: 'Koppeln ist noch nicht eingerichtet (CA fehlt).' };
  if (!frisch(a.sitzung.erstelltAm)) return { fehler: FRISCH_TEXT };
  return { ca };
}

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
  const wartend = verwaltung ? await mitKontext(a, (c) => wartetAufNeuKoppeln(c, b.id)) : null;
  // Display: schedules of the group or a wayfinding view of the same area
  // Other areas sharing the screen (Verwaltung)
  const mitnutzung = verwaltung
    ? await mitKontext(a, async (c) => ({
        liste: (await listMitnutzung(c, b.id)).map((m) => ({
          id: m.id,
          bereich: m.bereich,
          playlist: m.playlist,
          wann: `${tageText(m.tage)} ${m.von}–${m.bis}`,
          haeufigkeit: m.haeufigkeit,
        })),
        gaeste: await moeglicheGaeste(c, b.id),
      }))
    : null;
  const anzeige = verwaltung
    ? await mitKontext(a, async (c) => ({
        aktuell:
          (
            await c.query<{ wegweiser_id: string | null }>(
              'SELECT wegweiser_id FROM bildschirme WHERE id = $1',
              [b.id],
            )
          ).rows[0]?.wegweiser_id ?? null,
        wegweiser: (
          await c.query<{ id: string; name: string }>(
            `SELECT w.id, w.name FROM wegweiser w JOIN bildschirme b ON b.bereich_id = w.bereich_id
              WHERE b.id = $1 ORDER BY w.name`,
            [b.id],
          )
        ).rows,
      }))
    : null;
  const stand = b.player_id ? zertifikatStand(b.zertifikat_gueltig_bis) : null;
  const s = bildschirmStatus({
    letzterHeartbeat: b.letzter_heartbeat,
    messwerte: b.messwerte,
    gesperrt: b.gesperrt,
  });
  const m = b.messwerte as Record<string, unknown>;
  // Inputs to choose (0.110.0): the known ones, plus an unknown one the display reported.
  const eingaenge: string[] = [...DISPLAY_EINGAENGE];
  if (
    b.display_eingang &&
    b.display_eingang !== 'nicht' &&
    !eingaenge.includes(b.display_eingang)
  ) {
    eingaenge.push(b.display_eingang);
  }
  return {
    eingaenge,
    bildschirm: {
      id: b.id,
      kuerzel: kuerzel(b.nummer),
      name: b.name,
      gruppe: b.gruppe,
      gruppeId: b.gruppe_id,
      standort: b.standort,
      ausrichtung: b.ausrichtung,
      montage: montageVon(b.ausrichtung, b.drehung),
      geraeteart: geraeteartText(terminalVon(b)),
      displayEingang: b.display_eingang,
      aufloesung: b.aufloesung.replace('x', ' × '),
      letzteMeldung: b.letzter_heartbeat,
      status: s.status,
      statusText: STATUS_TEXT[s.status],
      gruende: [
        ...s.gruende,
        ...(wartend ? ['Kopplung nötig'] : []),
        ...(stand === 'abgelaufen' ? ['Zertifikat abgelaufen'] : []),
        ...(stand === 'knapp' ? ['Zertifikat bald abgelaufen und nicht erneuert'] : []),
      ],
      temperatur: typeof m.temperatur_c === 'number' ? m.temperatur_c : null,
      speicher: typeof m.speicher_belegt_prozent === 'number' ? m.speicher_belegt_prozent : null,
      signal: typeof m.signal_dbm === 'number' ? m.signal_dbm : null,
      version: b.version,
      geraet: b.player_id
        ? {
            gueltigBis: b.zertifikat_gueltig_bis,
            erneuerungAb: b.zertifikat_gueltig_bis
              ? new Date(b.zertifikat_gueltig_bis.getTime() - ERNEUERN_AB_TAGE * 864e5)
              : null,
            erneuertAm: b.zertifikat_erneuert_am,
            stand,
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
    darfBedienung: verwaltung,
    darfUmbenennen: darf(a.zugriff, 'verwaltung'),
    nameMax: BILDSCHIRM_NAME_MAX,
    anzeige,
    mitnutzung,
    darfAusmustern: darf(a.zugriff, 'verwaltung'),
    darfDiagnose: darf(a.zugriff, 'verwaltung'),
    darfGeraet: verwaltung && settings().ca !== null,
    frisch: frisch(a.sitzung.erstelltAm),
    wartend: wartend
      ? {
          id: wartend.id,
          kennung: `${wartend.geraetekennung.slice(0, 12)}…`,
          netz: wartend.netz,
          seit: wartend.erstellt_am,
        }
      : null,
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

  umbenennen: async (event) => {
    const a = requireRight(event.locals, 'verwaltung');
    const b = await laden(a, event.params.id);
    const name = String((await event.request.formData()).get('name') ?? '');
    try {
      await mitKontext(a, (c) => umbenennen(c, b, name, handelnd(a), clientIp(event)));
    } catch (err) {
      if (err instanceof BildschirmFehler) {
        return fail(400, { feld: 'name', fehler: err.message, werte: { name } });
      }
      throw err;
    }
    return { toast: 'Bildschirm umbenannt.', umbenannt: true };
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

  display_eingang: async (event) => {
    const a = requireRight(event.locals, 'verwaltung');
    const b = await laden(a, event.params.id);
    const wert = String((await event.request.formData()).get('display_eingang') ?? '');
    const erlaubt = [...DISPLAY_EINGAENGE, 'nicht', '', b.display_eingang ?? ''];
    if (!erlaubt.includes(wert)) return fail(400, { fehler: 'Wähle einen Eingang aus der Liste.' });
    try {
      await mitKontext(a, (c) =>
        setDisplayEingang(c, b, wert === '' ? null : wert, handelnd(a), clientIp(event)),
      );
    } catch (err) {
      if (err instanceof BildschirmFehler) return fail(400, { fehler: err.message });
      throw err;
    }
    return {
      toast:
        wert === ''
          ? 'Gespeichert. Der Player übernimmt den Eingang bei der nächsten Display-Prüfung.'
          : wert === 'nicht'
            ? 'Gespeichert. Der Player korrigiert den Eingang nicht mehr.'
            : `Gespeichert. Der Player hält das Display auf ${wert}.`,
    };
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

  mitnutzung: async (event) => {
    const a = requireRight(event.locals, 'verwaltung');
    const b = await laden(a, event.params.id);
    const form = await event.request.formData();
    const [bereich = '', playlist = ''] = String(form.get('playlist') ?? '').split(':');
    const werte = {
      playlist: String(form.get('playlist') ?? ''),
      von: String(form.get('von') ?? ''),
      bis: String(form.get('bis') ?? ''),
      haeufigkeit: String(form.get('haeufigkeit') ?? ''),
      tage_wahl: String(form.get('tage_wahl') ?? 'taeglich'),
    };
    const tage = tageAusFormular(form);
    if ('fehler' in tage) {
      return fail(400, { form: 'mitnutzung', werte, feld: 'tage', fehler: tage.fehler });
    }
    const g = mitnutzungSchema.safeParse({
      bereich,
      playlist,
      tage,
      von: werte.von,
      bis: werte.bis === '00:00' ? '24:00' : werte.bis,
      haeufigkeit: werte.haeufigkeit,
    });
    if (!g.success) {
      const i = g.error.issues[0]!;
      const f = String(i.path[0] ?? '');
      return fail(400, {
        form: 'mitnutzung',
        werte,
        feld: f === 'bereich' ? 'playlist' : f,
        fehler: i.message,
      });
    }
    try {
      await mitKontext(a, (c) => addMitnutzung(c, b.id, g.data, handelnd(a), clientIp(event)));
    } catch (err) {
      if (err instanceof MitnutzungFehler) {
        return fail(400, { form: 'mitnutzung', werte, feld: 'playlist', fehler: err.message });
      }
      throw err;
    }
    return { toast: 'Gespeichert. Die Playlist läuft mit dem nächsten Manifest mit.' };
  },

  mitnutzungEntfernen: async (event) => {
    const a = requireRight(event.locals, 'verwaltung');
    const b = await laden(a, event.params.id);
    const id = z.uuid().safeParse((await event.request.formData()).get('id'));
    if (!id.success) return fail(400, { fehler: 'Diese Mitnutzung gibt es nicht mehr.' });
    try {
      await mitKontext(a, (c) => removeMitnutzung(c, b.id, id.data, handelnd(a), clientIp(event)));
    } catch (err) {
      if (err instanceof MitnutzungFehler) return fail(400, { fehler: err.message });
      throw err;
    }
    return { toast: 'Mitnutzung entfernt.' };
  },

  anzeige: async (event) => {
    const a = requireRight(event.locals, 'verwaltung');
    const b = await laden(a, event.params.id);
    const wert = String((await event.request.formData()).get('anzeige') ?? '');
    if (wert !== 'zeitplan' && !uuid.safeParse(wert).success) {
      return fail(400, { fehler: 'Wähle, was der Bildschirm zeigt.' });
    }
    let name: string | null;
    try {
      name = await mitKontext(a, (c) =>
        setBildschirmWegweiser(
          c,
          b.id,
          wert === 'zeitplan' ? null : wert,
          handelnd(a),
          clientIp(event),
        ),
      );
    } catch (err) {
      if (err instanceof InhaltFehler) return fail(400, { fehler: err.message });
      throw err;
    }
    return {
      toast: name
        ? `Gespeichert. Der Bildschirm zeigt mit dem nächsten Manifest dauerhaft den Wegweiser „${name}“.`
        : 'Gespeichert. Der Bildschirm zeigt mit dem nächsten Manifest wieder die Zeitpläne seiner Gruppe.',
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

  neu_koppeln: async (event) => {
    const a = requireRight(event.locals, 'verwaltung');
    const b = await laden(a, event.params.id);
    const g = geraetPruefen(a);
    if (!g.ca) return fail(400, { fehler: g.fehler });
    const k = uuid.safeParse((await event.request.formData()).get('kopplung'));
    if (!k.success) return fail(400, { fehler: 'Das Gerät wartet nicht mehr.' });
    const ca = await serverCa();
    try {
      await mitKontext(a, (c) =>
        neuKoppeln(c, b.id, k.data, ca, g.ca.intermediateCertPem, handelnd(a), clientIp(event)),
      );
    } catch (err) {
      if (err instanceof KopplungsFehler) return fail(400, { fehler: err.message });
      throw err;
    }
    return { toast: 'Neu gekoppelt. Das Gerät verbindet sich in wenigen Sekunden wieder.' };
  },

  tauschen: async (event) => {
    const a = requireRight(event.locals, 'verwaltung');
    const b = await laden(a, event.params.id);
    const g = geraetPruefen(a);
    if (!g.ca) return fail(400, { fehler: g.fehler, feld: 'tausch', code: '' });
    const code = String((await event.request.formData()).get('code') ?? '');
    if (!tauschLimit.hit(a.sitzung.benutzer.id)) {
      return fail(429, {
        fehler: 'Zu viele Versuche. Warte bitte einige Minuten.',
        feld: 'tausch',
        code,
      });
    }
    const ca = await serverCa();
    try {
      await mitKontext(a, (c) =>
        geraetTauschen(
          c,
          b.id,
          code,
          settings().settingsKey,
          ca,
          g.ca.intermediateCertPem,
          handelnd(a),
          clientIp(event),
        ),
      );
    } catch (err) {
      if (err instanceof KopplungsFehler)
        return fail(400, { fehler: err.message, feld: 'tausch', code });
      throw err;
    }
    return { toast: 'Gerät getauscht. Das neue Gerät übernimmt alle Einstellungen.' };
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
