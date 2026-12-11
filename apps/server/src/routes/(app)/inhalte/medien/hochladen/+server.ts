// Upload of an image or video (spec 7.1). The body is the raw file (no multipart), streamed
// to the media volume while it is hashed; the kind is recognised by content. The worker
// converts it afterwards.
import { error, json } from '@sveltejs/kit';
import { z } from 'zod';
import { inhaltsBereiche } from '#lib/server/auth/rights.ts';
import { isSameOrigin } from '#lib/server/auth/login.ts';
import { limitFromEnv, uploadLimit } from '#lib/server/ratelimit.ts';
import { handelnd, mitInhaltsKontext, requireRight } from '#lib/server/guard.ts';
import { createMedium, InhaltFehler, vorhandenesMedium } from '#lib/server/inhalte.ts';
import { empfangen, medienPfad, uebernehmen, ZuGross } from '#lib/server/medien/ablage.ts';
import { erkennen } from '#lib/server/medien/erkennen.ts';
import { clientIp } from '#lib/server/request.ts';
import { unlink } from 'node:fs/promises';
import type { RequestHandler } from './$types';

const MB = 1024 * 1024;
const grenzenAusUmgebung = () => ({
  bild: limitFromEnv('MEDIEN_MAX_BILD_MB', 50) * MB,
  video: limitFromEnv('MEDIEN_MAX_VIDEO_MB', 2048) * MB,
});

const params = z.object({
  bereich: z.uuid(),
  name: z.string().trim().min(1).max(120),
});

function fehler(status: number, meldung: string) {
  return json({ fehler: meldung }, { status });
}

export const POST: RequestHandler = async (event) => {
  const a = requireRight(event.locals, 'inhalte');
  if (!isSameOrigin(event.request, event.url)) error(403, 'Anfrage von fremder Seite abgelehnt.');
  const p = params.safeParse({
    bereich: event.url.searchParams.get('bereich'),
    name: event.url.searchParams.get('name'),
  });
  if (!p.success) return fehler(400, 'Name oder Bereich fehlt.');
  if (!inhaltsBereiche(a.zugriff).includes(p.data.bereich)) {
    return fehler(403, 'In diesem Bereich darfst du keine Medien hochladen.');
  }
  if (!uploadLimit.hit(a.sitzung.benutzer.id)) {
    return fehler(429, 'Zu viele Uploads. Warte ein paar Minuten.');
  }
  const root = medienPfad();
  if (!root) return fehler(503, 'Die Medienablage ist nicht eingerichtet. Wende dich an die IT.');
  const body = event.request.body;
  if (!body) return fehler(400, 'Die Datei ist leer.');

  const grenzen = grenzenAusUmgebung();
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
    const m = await mitInhaltsKontext(a, async (c) => {
      const da = await vorhandenesMedium(c, p.data.bereich, eingang.sha256);
      if (da) return { da };
      return createMedium(
        c,
        {
          bereichId: p.data.bereich,
          name: p.data.name,
          art: art.art,
          datei: { sha256: eingang.sha256, mime: art.mime, groesse: eingang.groesse },
        },
        handelnd(a),
        clientIp(event),
      );
    });
    // The stored file stays: it belongs to the existing medium (content-addressed).
    if ('da' in m) {
      return json(
        { fehler: `Schon vorhanden als „${m.da.name}“.`, vorhanden: m.da },
        { status: 409 },
      );
    }
    return json({ id: m.id }, { status: 201 });
  } catch (err) {
    if (err instanceof InhaltFehler) return fehler(400, err.message);
    throw err;
  }
};
