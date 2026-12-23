import { fail } from '@sveltejs/kit';
import { z } from 'zod';
import { handelnd, mitKontext, requireRight } from '#lib/server/guard.ts';
import { medienPfad } from '#lib/server/medien/ablage.ts';
import { limitFromEnv } from '#lib/server/ratelimit.ts';
import { clientIp } from '#lib/server/request.ts';
import { entfernen } from '#lib/server/medien/ablage.ts';
import {
  freigabeSetzen,
  pruefungLoeschen,
  updateErneutSenden,
  updateJetztSenden,
  updateLoeschen,
  updateRingSetzen,
  UpdateFehler,
  updatesSeite,
} from '#lib/server/update/seite.ts';
import { ARTEN, updateName, type Art } from '#lib/server/update/agent-paket.ts';
import type { Ring } from '#lib/server/update/verteilen.ts';
import {
  auftragAbbrechen,
  auftragAnlegen,
  BauFehler,
  bauEinstellungen,
  bauListe,
  FRISCH_MS,
  INSTALLER_STUNDEN,
  letzteZeilen,
} from '#lib/server/bau.ts';
import { APP_VERSION } from '#lib/server/version.ts';
import { betrifftText, mindestVersion } from '#lib/versionen.ts';
import type { Actions, PageServerLoad } from './$types';

// Verwaltung › Updates (spec 6.6, step 5): only the IT.
export const load: PageServerLoad = async ({ locals }) => {
  const a = requireRight(locals, 'verwaltung');
  const e = bauEinstellungen();
  const [seite, auftraege] = await mitKontext(a, async (c) => [
    await updatesSeite(c),
    e.token && e.ausgabe ? await bauListe(c) : [],
  ]);
  return {
    ...seite,
    eingerichtet: medienPfad() !== null,
    // Which version of a part is still current (spec 15.1)
    version: APP_VERSION,
    betrifft: betrifftText(APP_VERSION),
    mindest: { image: mindestVersion('image'), agent: mindestVersion('agent') },
    grenzeMb: limitFromEnv('UPDATE_MAX_MB', 4096),
    // Build from the admin UI
    bau: {
      eingerichtet: !!(e.token && e.ausgabe),
      version: APP_VERSION,
      stunden: INSTALLER_STUNDEN,
      frisch: Date.now() - a.sitzung.erstelltAm.getTime() < FRISCH_MS,
      // Until when the stick may be downloaded; the page switches the button in time instead of
      // offering a download the server refuses (0.133.3). The server checks again on download.
      frischBis: new Date(a.sitzung.erstelltAm.getTime() + FRISCH_MS).toISOString(),
      auftraege: auftraege.map((x) => ({
        id: x.id,
        version: x.version,
        update: x.mit_update,
        installer: x.mit_installer,
        agent: x.mit_agent,
        status: x.status,
        meldung: x.meldung,
        zeilen: letzteZeilen(x.log),
        von: x.erstellt_von_name,
        erstelltAm: x.erstellt_am,
        gestartetAm: x.gestartet_am,
        beendetAm: x.beendet_am,
        installerDatei: x.installer_datei,
        installerGroesse: x.installer_groesse === null ? null : Number(x.installer_groesse),
        installerBis: x.installer_bis,
      })),
    },
  };
};

const artSchema = z.enum(ARTEN).default('image');
const versionSchema = z.string().regex(/^[A-Za-z0-9._][A-Za-z0-9._-]{0,12}$/);
const ringSchema = z.enum(['0', '1', '2']).transform((r) => Number(r) as Ring);

export const actions: Actions = {
  bauen: async (event) => {
    const a = requireRight(event.locals, 'verwaltung');
    const e = bauEinstellungen();
    if (!e.token || !e.ausgabe)
      return fail(400, { fehler: 'Der Bau-Dienst ist nicht eingerichtet.' });
    const f = await event.request.formData();
    try {
      await mitKontext(a, (c) =>
        auftragAnlegen(
          c,
          {
            version: APP_VERSION,
            update: f.get('update') === 'ja',
            installer: f.get('installer') === 'ja',
            agent: f.get('agent') === 'ja',
          },
          handelnd(a),
          clientIp(event),
        ),
      );
    } catch (err) {
      if (err instanceof BauFehler) return fail(400, { fehler: err.message });
      throw err;
    }
    const image = f.get('update') === 'ja' || f.get('installer') === 'ja';
    return {
      toast: `Bau von ${APP_VERSION} gestartet. Das dauert ${image ? 'etwa 10 bis 20' : 'wenige'} Minuten.`,
    };
  },

  bau_abbrechen: async (event) => {
    const a = requireRight(event.locals, 'verwaltung');
    const id = z.uuid().safeParse((await event.request.formData()).get('auftrag'));
    if (!id.success) return fail(400, { fehler: 'Diesen Bau gibt es nicht.' });
    const ok = await mitKontext(a, (c) =>
      auftragAbbrechen(c, id.data, handelnd(a), clientIp(event)),
    );
    if (!ok) return fail(400, { fehler: 'Dieser Bau läuft nicht mehr.' });
    return { toast: 'Bau abgebrochen. Der Bau-Dienst hält in wenigen Sekunden an.' };
  },

  jetzt: async (event) => {
    const a = requireRight(event.locals, 'verwaltung');
    const id = z.uuid().safeParse((await event.request.formData()).get('bildschirm'));
    if (!id.success) return fail(400, { fehler: 'Diesen Bildschirm gibt es nicht.' });
    let r: { version: string; name: string; paket: Art };
    try {
      r = await mitKontext(a, (c) => updateJetztSenden(c, id.data, handelnd(a), clientIp(event)));
    } catch (err) {
      if (err instanceof UpdateFehler) return fail(400, { fehler: err.message });
      throw err;
    }
    return {
      toast:
        r.paket === 'agent'
          ? `${r.name} lädt den Agent ${r.version} jetzt. Danach lädt die Anzeige kurz neu.`
          : `${r.name} lädt ${r.version} jetzt und startet danach neu.`,
    };
  },

  erneut: async (event) => {
    const a = requireRight(event.locals, 'verwaltung');
    const id = z.uuid().safeParse((await event.request.formData()).get('bildschirm'));
    if (!id.success) return fail(400, { fehler: 'Diesen Bildschirm gibt es nicht.' });
    let r: { version: string; name: string; paket: Art };
    try {
      r = await mitKontext(a, (c) => updateErneutSenden(c, id.data, handelnd(a), clientIp(event)));
    } catch (err) {
      if (err instanceof UpdateFehler) return fail(400, { fehler: err.message });
      throw err;
    }
    return {
      toast: `${r.name} versucht ${r.version} erneut – im Nacht-Fenster oder mit „Jetzt einspielen“.`,
    };
  },

  freigeben: async (event) => {
    const a = requireRight(event.locals, 'verwaltung');
    const f = await event.request.formData();
    const p = z
      .object({
        art: artSchema,
        version: versionSchema,
        ring: z.union([ringSchema, z.literal('zurueck').transform(() => null)]),
      })
      .safeParse({
        art: f.get('art') ?? undefined,
        version: f.get('version'),
        ring: f.get('ring'),
      });
    if (!p.success) return fail(400, { fehler: 'Wähle, für welchen Ring das Update gelten soll.' });
    try {
      await mitKontext(a, (c) =>
        freigabeSetzen(c, p.data.version, p.data.ring, handelnd(a), clientIp(event), p.data.art),
      );
    } catch (err) {
      if (err instanceof UpdateFehler) return fail(400, { fehler: err.message });
      throw err;
    }
    const was = `${p.data.art === 'agent' ? 'Agent ' : ''}${p.data.version}`;
    return {
      toast:
        p.data.ring === null
          ? `Freigabe von ${was} zurückgezogen.`
          : `${was} freigegeben bis Ring ${p.data.ring}. Die Player laden es im Nacht-Fenster.`,
    };
  },

  loeschen: async (event) => {
    const a = requireRight(event.locals, 'verwaltung');
    const f = await event.request.formData();
    const p = z
      .object({ art: artSchema, version: versionSchema })
      .safeParse({ art: f.get('art') ?? undefined, version: f.get('version') });
    if (!p.success) return fail(400, { fehler: 'Dieses Update gibt es nicht.' });
    const { art, version } = p.data;
    let frei: string[];
    try {
      frei = await mitKontext(a, (c) =>
        updateLoeschen(c, version, handelnd(a), clientIp(event), art),
      );
    } catch (err) {
      if (err instanceof UpdateFehler) return fail(400, { fehler: err.message });
      throw err;
    }
    // After the commit: files no update needs any more.
    const root = medienPfad();
    if (root) for (const sha of frei) await entfernen(root, sha).catch(() => undefined);
    return { toast: `${updateName(art, version)} gelöscht.` };
  },

  pruefung_loeschen: async (event) => {
    const a = requireRight(event.locals, 'verwaltung');
    const id = z.uuid().safeParse((await event.request.formData()).get('pruefung'));
    if (!id.success) return fail(400, { fehler: 'Diese Prüfung gibt es nicht.' });
    try {
      await mitKontext(a, (c) => pruefungLoeschen(c, id.data, handelnd(a), clientIp(event)));
    } catch (err) {
      if (err instanceof UpdateFehler) return fail(400, { fehler: err.message });
      throw err;
    }
    return { toast: 'Eintrag gelöscht.' };
  },

  ring: async (event) => {
    const a = requireRight(event.locals, 'verwaltung');
    const f = await event.request.formData();
    // one or several screens (selection in the table)
    const p = z
      .object({ bildschirme: z.array(z.uuid()).min(1).max(500), ring: ringSchema })
      .safeParse({ bildschirme: f.getAll('bildschirm'), ring: f.get('ring') });
    if (!p.success) return fail(400, { fehler: 'Wähle Bildschirme und Ring 0, 1 oder 2.' });
    try {
      await mitKontext(a, async (c) => {
        for (const b of p.data.bildschirme)
          await updateRingSetzen(c, b, p.data.ring, handelnd(a), clientIp(event));
      });
    } catch (err) {
      if (err instanceof UpdateFehler) return fail(400, { fehler: err.message });
      throw err;
    }
    const n = p.data.bildschirme.length;
    return {
      toast: n === 1 ? 'Ring gespeichert.' : `Ring für ${n} Bildschirme gespeichert.`,
    };
  },
};
