import { error, fail } from '@sveltejs/kit';
import { z } from 'zod';
import { darf } from '#lib/server/auth/rights.ts';
import { bildschirmStatus, STATUS_TEXT } from '#lib/server/bildschirm-status.ts';
import { getBildschirm, kuerzel, listBildschirme, sendBefehl } from '#lib/server/bildschirme.ts';
import { letzterScreenshot, wiedergabeAus } from '#lib/server/flotte.ts';
import { bildschirmManifest, ohneFassung, sollAnzeige } from '#lib/server/grossansicht.ts';
import { handelnd, mitKontext, requireRight, type Angemeldet } from '#lib/server/guard.ts';
import { clientIp } from '#lib/server/request.ts';
import { playerWebPfad } from '#lib/server/vorschau.ts';
import type { Actions, PageServerLoad } from './$types';

const uuid = z.uuid();

async function laden(a: Angemeldet, id: string) {
  if (!uuid.safeParse(id).success) error(404, 'Diesen Bildschirm gibt es nicht.');
  const b = await mitKontext(a, (c) => getBildschirm(c, id));
  if (!b) error(404, 'Diesen Bildschirm gibt es nicht.');
  return b;
}

// Large view (spec 6.4): preview (should) and screenshot (is, only the IT), side bar with
// what plays now and next and hints, paging through the screens of the list.
export const load: PageServerLoad = async ({ locals, params, url }) => {
  const a = requireRight(locals, 'bildschirme');
  const b = await laden(a, params.id);
  const it = darf(a.zugriff, 'verwaltung');
  const g = url.searchParams.get('gruppe');
  const gruppe = g && uuid.safeParse(g).success ? g : null;
  const ansicht =
    it && url.searchParams.get('ansicht') === 'screenshot' ? 'screenshot' : 'vorschau';
  const jetzt = new Date();

  return mitKontext(a, async (c) => {
    const manifest = await bildschirmManifest(c, b.id);
    const soll = manifest ? sollAnzeige(manifest, jetzt) : null;
    const s = bildschirmStatus(
      { letzterHeartbeat: b.letzter_heartbeat, messwerte: b.messwerte, gesperrt: b.gesperrt },
      jetzt.getTime(),
    );
    const ist = wiedergabeAus(b.messwerte as Record<string, unknown>);
    const hinweise = [...s.gruende];
    if (s.status === 'offline')
      hinweise.unshift('Offline: Der Player meldet sich nicht und spielt den letzten Stand.');
    if (s.status === 'nie_verbunden') hinweise.unshift('Noch nie verbunden.');
    const wort = b.ausrichtung === 'hoch' ? 'Hochformat' : 'Querformat';
    for (const anz of [soll?.jetzt, soll?.naechstes?.anzeige]) {
      if (!anz?.playlistId) continue;
      const n = await ohneFassung(c, anz.playlistId, b.ausrichtung);
      if (n > 0) {
        hinweise.push(
          `${n === 1 ? '1 Folie' : `${n} Folien`} von „${anz.text}“ ohne ${wort}: ${n === 1 ? 'wird' : 'werden'} übersprungen.`,
        );
      }
    }
    if (!manifest) hinweise.push('Noch kein Manifest für diesen Bildschirm.');

    const liste = await listBildschirme(c, gruppe);
    const i = liste.findIndex((x) => x.id === b.id);
    const nachbar = (j: number) => {
      const x = i >= 0 ? liste[(j + liste.length) % liste.length] : undefined;
      return x && x.id !== b.id ? { id: x.id, name: x.name } : null;
    };

    return {
      bildschirm: {
        id: b.id,
        kuerzel: kuerzel(b.nummer),
        name: b.name,
        ausrichtung: b.ausrichtung,
        status: s.status,
        statusText: STATUS_TEXT[s.status],
        letzteMeldung: b.letzter_heartbeat,
      },
      ansicht,
      gruppe,
      it,
      vorschau: playerWebPfad() !== null && manifest !== null,
      soll: soll
        ? {
            jetzt: soll.jetzt,
            naechstes: soll.naechstes
              ? { ab: soll.naechstes.ab, anzeige: soll.naechstes.anzeige }
              : null,
          }
        : null,
      ist: s.status === 'offline' ? null : ist,
      hinweise,
      screenshot: it ? await letzterScreenshot(c, b.id) : null,
      darfScreenshot: it && !!b.player_id,
      vorher: nachbar(i - 1),
      nachher: nachbar(i + 1),
      position: i >= 0 ? { nr: i + 1, von: liste.length } : null,
    };
  });
};

export const actions: Actions = {
  screenshot: async (event) => {
    const a = requireRight(event.locals, 'verwaltung');
    const b = await laden(a, event.params.id);
    if (!b.player_id) return fail(400, { fehler: 'Dieser Bildschirm hat kein aktives Gerät.' });
    await mitKontext(a, (c) => sendBefehl(c, b, 'screenshot', handelnd(a), clientIp(event)));
    return {
      toast: 'Screenshot angefordert. Er erscheint nach einigen Sekunden; lade die Seite dann neu.',
    };
  },
};
