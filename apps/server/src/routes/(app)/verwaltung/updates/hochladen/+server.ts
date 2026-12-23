// Upload of an image update package (spec 6.6, Verwaltung › Updates): the raw tar from
// build.sh --update or --agent, streamed to the media volume while it is hashed. The worker checks,
// signs and records it (job update.pruefen).
import { error, json } from '@sveltejs/kit';
import { basename } from 'node:path';
import { unlink } from 'node:fs/promises';
import { isSameOrigin } from '#lib/server/auth/login.ts';
import { handelnd, mitKontext, requireRight } from '#lib/server/guard.ts';
import { empfangen, medienPfad, ZuGross } from '#lib/server/medien/ablage.ts';
import { limitFromEnv, uploadLimit } from '#lib/server/ratelimit.ts';
import { clientIp } from '#lib/server/request.ts';
import { pruefungAnlegen } from '#lib/server/update/seite.ts';
import { istReleaseVersion, versionAusName, versionFehler } from '#lib/update-live.ts';
import type { RequestHandler } from './$types';

const MB = 1024 * 1024;

function fehler(status: number, meldung: string) {
  return json({ fehler: meldung }, { status });
}

export const POST: RequestHandler = async (event) => {
  const a = requireRight(event.locals, 'verwaltung');
  if (!isSameOrigin(event.request, event.url)) error(403, 'Anfrage von fremder Seite abgelehnt.');
  const name = (event.url.searchParams.get('name') ?? '').trim();
  if (!/^[A-Za-z0-9._ -]{1,200}$/.test(name) || !name.toLowerCase().endsWith('.tar')) {
    return fehler(
      400,
      'Wähle das Paket aus dem Bau (infobildschirme-update_<Version>.tar oder infobildschirme-agent_<Version>.tar).',
    );
  }
  const version = versionAusName(name);
  if (version && !istReleaseVersion(version)) return fehler(400, versionFehler(version));
  if (!uploadLimit.hit(a.sitzung.benutzer.id)) {
    return fehler(429, 'Zu viele Uploads. Warte ein paar Minuten.');
  }
  const root = medienPfad();
  if (!root) return fehler(503, 'Die Medienablage ist nicht eingerichtet.');
  const body = event.request.body;
  if (!body) return fehler(400, 'Die Datei ist leer.');
  const grenze = limitFromEnv('UPDATE_MAX_MB', 4096) * MB;
  let eingang;
  try {
    eingang = await empfangen(root, body as unknown as AsyncIterable<Uint8Array>, () => grenze);
  } catch (err) {
    if (err instanceof ZuGross) {
      return fehler(
        413,
        `Das Paket ist größer als ${Math.round(grenze / MB).toLocaleString('de-DE')} MB.`,
      );
    }
    throw err;
  }
  if (eingang.groesse === 0) {
    await unlink(eingang.pfad).catch(() => undefined);
    return fehler(400, 'Die Datei ist leer.');
  }
  try {
    await mitKontext(a, (c) =>
      pruefungAnlegen(
        c,
        {
          datei: basename(eingang.pfad),
          dateiname: name,
          groesse: eingang.groesse,
          sha256: eingang.sha256,
        },
        handelnd(a),
        clientIp(event),
      ),
    );
  } catch (err) {
    await unlink(eingang.pfad).catch(() => undefined);
    throw err;
  }
  return json({ sha256: eingang.sha256 }, { status: 202 });
};
