// Replace the file of a medium (from 0.85.0): raw body like the upload, recognised by content,
// same kind only; the medium keeps its name and usages, the worker converts the new file.
import { error, json } from '@sveltejs/kit';
import { unlink } from 'node:fs/promises';
import { z } from 'zod';
import { isSameOrigin } from '#lib/server/auth/login.ts';
import { handelnd, mitInhaltsKontext, requireRight } from '#lib/server/guard.ts';
import { InhaltFehler, mediumErsetzen } from '#lib/server/inhalte.ts';
import { empfangen, medienPfad, uebernehmen, ZuGross } from '#lib/server/medien/ablage.ts';
import { erkennen } from '#lib/server/medien/erkennen.ts';
import { limitFromEnv, uploadLimit } from '#lib/server/ratelimit.ts';
import { clientIp } from '#lib/server/request.ts';
import type { RequestHandler } from './$types';

const MB = 1024 * 1024;
const fehler = (status: number, meldung: string) => json({ fehler: meldung }, { status });

export const POST: RequestHandler = async (event) => {
  const a = requireRight(event.locals, 'inhalte');
  if (!isSameOrigin(event.request, event.url)) error(403, 'Anfrage von fremder Seite abgelehnt.');
  if (!z.uuid().safeParse(event.params.id).success)
    return fehler(404, 'Dieses Medium gibt es nicht.');
  if (!uploadLimit.hit(a.sitzung.benutzer.id)) {
    return fehler(429, 'Zu viele Uploads. Warte ein paar Minuten.');
  }
  const root = medienPfad();
  if (!root) return fehler(503, 'Die Medienablage ist nicht eingerichtet. Wende dich an die IT.');
  const body = event.request.body;
  if (!body) return fehler(400, 'Die Datei ist leer.');
  const grenzen = {
    bild: limitFromEnv('MEDIEN_MAX_BILD_MB', 50) * MB,
    video: limitFromEnv('MEDIEN_MAX_VIDEO_MB', 2048) * MB,
  };
  let eingang;
  try {
    eingang = await empfangen(root, body as unknown as AsyncIterable<Uint8Array>, (kopf) => {
      const art = erkennen(kopf);
      return art ? grenzen[art.art] : 0;
    });
  } catch (err) {
    if (err instanceof ZuGross) {
      return err.grenze === 0
        ? fehler(415, 'Nur Bilder (JPEG, PNG, WebP) und Videos (MP4, MOV, WebM) sind möglich.')
        : fehler(413, `Die Datei ist größer als ${Math.round(err.grenze / MB)} MB.`);
    }
    throw err;
  }
  const art = erkennen(eingang.kopf);
  if (!art || eingang.groesse === 0) {
    await unlink(eingang.pfad).catch(() => undefined);
    return fehler(415, 'Nur Bilder (JPEG, PNG, WebP) und Videos (MP4, MOV, WebM) sind möglich.');
  }
  await uebernehmen(root, eingang.pfad, eingang.sha256);
  try {
    await mitInhaltsKontext(a, (c) =>
      mediumErsetzen(
        c,
        event.params.id,
        { sha256: eingang.sha256, mime: art.mime, groesse: eingang.groesse, art: art.art },
        handelnd(a),
        clientIp(event),
      ),
    );
  } catch (err) {
    if (err instanceof InhaltFehler) return fehler(400, err.message);
    throw err;
  }
  return json({ ok: true });
};
