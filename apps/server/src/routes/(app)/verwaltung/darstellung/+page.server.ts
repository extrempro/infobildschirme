import { fail } from '@sveltejs/kit';
import { handelnd, mitKontext, requireRight } from '#lib/server/guard.ts';
import {
  darstellungLaden,
  DarstellungFehler,
  farbenAus,
  fussAus,
  qrAus,
  wichtigAus,
  STANDARD_WICHTIG,
  istWoff2,
  kopfAus,
  kontrastZuWeiss,
  logoErkennen,
  logoSetzen,
  MAX_KOPF,
  MAX_LOGO_BYTES,
  MAX_SCHRIFT_BYTES,
  SCHRIFT_ARTEN,
  schriftSetzen,
  STANDARD_FARBE,
  texteSpeichern,
  type SchriftArt,
} from '#lib/server/darstellung.ts';
import { kontrastText } from '#lib/farben.ts';
import { medienPfad, speichern } from '#lib/server/medien/ablage.ts';
import { clientIp } from '#lib/server/request.ts';
import type { Actions, PageServerLoad } from './$types';

// Verwaltung › Darstellung (decision 12/2026): look of the template slides – colours, brand
// line per section, web address, own fonts, logo (converted by the worker). Only the IT.
export const load: PageServerLoad = async ({ locals }) => {
  const a = requireRight(locals, 'verwaltung');
  return mitKontext(a, async (c) => {
    const d = await darstellungLaden(c);
    const sparten = await c.query<{ sparte: string }>(
      `SELECT DISTINCT sparte FROM spielplan_produktionen
        WHERE aktiv AND sparte IS NOT NULL ORDER BY sparte`,
    );
    const shas = [d.schriften.titel, d.schriften.text].filter((x): x is string => !!x);
    const dateien = await c.query<{ sha256: string; groesse: string; erstellt_am: Date }>(
      'SELECT sha256, groesse::text AS groesse, erstellt_am FROM dateien WHERE sha256 = ANY ($1::text[])',
      [shas],
    );
    const schrift = (sha: string | null) => {
      const z = dateien.rows.find((x) => x.sha256 === sha);
      return z ? { kb: Math.ceil(Number(z.groesse) / 1024), seit: z.erstellt_am } : null;
    };
    return {
      farben: d.farben.map((f) => ({
        farbe: f,
        kontrast: kontrastText(kontrastZuWeiss(f)),
      })),
      standardFarbe: STANDARD_FARBE,
      kopf: d.kopf,
      fuss: d.fuss,
      qr: d.qr,
      wichtig: d.wichtig ?? '',
      standardWichtig: STANDARD_WICHTIG,
      sparten: sparten.rows.map((r) => r.sparte),
      schriften: { titel: schrift(d.schriften.titel), text: schrift(d.schriften.text) },
      maxKopf: MAX_KOPF,
      maxSchriftKb: Math.floor(MAX_SCHRIFT_BYTES / 1024),
      logo: d.logo
        ? {
            // the image changes with each upload: its hash keeps the browser from showing the old one
            bild: d.logo.datei
              ? `/verwaltung/darstellung/logo?v=${d.logo.datei.slice(0, 12)}`
              : null,
            fehler: d.logo.fehler,
            inArbeit: !d.logo.datei && !d.logo.fehler,
          }
        : null,
      maxLogoKb: Math.floor(MAX_LOGO_BYTES / 1024),
    };
  });
};

export const actions: Actions = {
  texte: async (event) => {
    const a = requireRight(event.locals, 'verwaltung');
    const f = await event.request.formData();
    try {
      const fuss = fussAus(f);
      const teil = {
        farben: farbenAus(String(f.get('farben') ?? '')),
        kopf: kopfAus(f),
        fuss,
        qr: qrAus(f, fuss),
        wichtig: wichtigAus(String(f.get('wichtig') ?? '')),
      };
      await mitKontext(a, (c) => texteSpeichern(c, teil, handelnd(a), clientIp(event)));
    } catch (err) {
      if (err instanceof DarstellungFehler) return fail(400, { fehler: err.message });
      throw err;
    }
    return {
      toast: 'Darstellung gespeichert. Die Bildschirme übernehmen sie beim nächsten Abgleich.',
    };
  },
  schrift: async (event) => {
    const a = requireRight(event.locals, 'verwaltung');
    const f = await event.request.formData();
    const art = String(f.get('art') ?? '') as SchriftArt;
    if (!SCHRIFT_ARTEN.includes(art)) return fail(400, { fehler: 'Unbekannte Schrift.' });
    const datei = f.get('datei');
    if (!(datei instanceof File) || datei.size === 0) {
      return fail(400, { fehler: 'Wähle eine Schriftdatei (WOFF2).', schriftFeld: art });
    }
    if (datei.size > MAX_SCHRIFT_BYTES) {
      return fail(400, {
        fehler: `Die Datei ist zu groß (höchstens ${Math.floor(MAX_SCHRIFT_BYTES / 1024)} KB).`,
        schriftFeld: art,
      });
    }
    const inhalt = Buffer.from(await datei.arrayBuffer());
    if (!istWoff2(inhalt)) {
      return fail(400, {
        fehler: 'Das ist keine WOFF2-Datei. Wandle die Schrift vorher in WOFF2 um.',
        schriftFeld: art,
      });
    }
    const root = medienPfad();
    if (!root) return fail(503, { fehler: 'Der Medienspeicher ist nicht eingerichtet.' });
    const sha256 = await speichern(root, inhalt);
    await mitKontext(a, (c) =>
      schriftSetzen(c, art, { sha256, groesse: inhalt.length }, handelnd(a), clientIp(event)),
    );
    return { toast: 'Schrift gespeichert.' };
  },
  schrift_entfernen: async (event) => {
    const a = requireRight(event.locals, 'verwaltung');
    const art = String((await event.request.formData()).get('art') ?? '') as SchriftArt;
    if (!SCHRIFT_ARTEN.includes(art)) return fail(400, { fehler: 'Unbekannte Schrift.' });
    await mitKontext(a, (c) => schriftSetzen(c, art, null, handelnd(a), clientIp(event)));
    return { toast: 'Schrift entfernt. Die Bildschirme nehmen wieder die Standardschrift.' };
  },
  logo: async (event) => {
    const a = requireRight(event.locals, 'verwaltung');
    const datei = (await event.request.formData()).get('datei');
    if (!(datei instanceof File) || datei.size === 0) {
      return fail(400, { fehler: 'Wähle eine Logodatei (SVG, PNG oder WebP).', logoFeld: true });
    }
    if (datei.size > MAX_LOGO_BYTES) {
      return fail(400, {
        fehler: `Die Datei ist zu groß (höchstens ${Math.floor(MAX_LOGO_BYTES / 1024)} KB).`,
        logoFeld: true,
      });
    }
    const inhalt = Buffer.from(await datei.arrayBuffer());
    const mime = logoErkennen(inhalt);
    if (!mime) {
      return fail(400, {
        fehler: 'Das ist kein SVG, PNG oder WebP. Speichere das Logo in einem dieser Formate.',
        logoFeld: true,
      });
    }
    const root = medienPfad();
    if (!root) return fail(503, { fehler: 'Der Medienspeicher ist nicht eingerichtet.' });
    const sha256 = await speichern(root, inhalt);
    await mitKontext(a, (c) => logoSetzen(c, { sha256, mime }, handelnd(a), clientIp(event)));
    return { toast: 'Logo hochgeladen. Es wird jetzt für die Bildschirme umgerechnet.' };
  },
  logo_entfernen: async (event) => {
    const a = requireRight(event.locals, 'verwaltung');
    await mitKontext(a, (c) => logoSetzen(c, null, handelnd(a), clientIp(event)));
    return { toast: 'Logo entfernt. Die Bildschirme zeigen wieder das Logo des Geräts.' };
  },
};
