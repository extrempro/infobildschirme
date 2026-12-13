// Look of the template slides (decision 12/2026), set by the IT under Verwaltung › Darstellung:
// accent colours, brand line in the head per section, web address at the foot, own fonts and
// the logo (from 0.51.0; converted by the worker).
// Stored in `einstellungen` (key „darstellung“); a change rebuilds all manifests.
// Nothing of it belongs in the repository: names, brand and fonts come in at runtime.
import type { PoolClient } from 'pg';
import { z } from 'zod';
import { writeAudit } from './audit.ts';

export const SCHLUESSEL = 'darstellung';
/** Token screen-accent: the colour until the IT sets its own. */
export const STANDARD_FARBE = '#2f5bd3';
/** Token screen-important: band of important foot texts (from 0.89.0), white text on it. */
export const STANDARD_WICHTIG = '#b4530b';
export const MAX_FARBEN = 8;
export const MAX_KOPF = 20;
/** Upper limit for one font file (form requests stay under 1 MB). */
export const MAX_SCHRIFT_BYTES = 900 * 1024;
export const SCHRIFT_ARTEN = ['titel', 'text'] as const;
/** Upper limit for the logo file (same form limit as the fonts). */
export const MAX_LOGO_BYTES = 900 * 1024;
export const LOGO_MIMES = ['image/png', 'image/webp', 'image/svg+xml'] as const;
export type LogoMime = (typeof LOGO_MIMES)[number];
export type SchriftArt = (typeof SCHRIFT_ARTEN)[number];

export class DarstellungFehler extends Error {}

const sha = z.string().regex(/^[0-9a-f]{64}$/);
const gespeichert = z.object({
  farben: z
    .array(z.string().regex(/^#[0-9a-f]{6}$/))
    .max(MAX_FARBEN)
    .catch([]),
  kopf: z
    .array(
      z.object({
        sparte: z.string().min(1).max(60).nullable(),
        links: z.string().min(1).max(60),
        rechts: z.string().min(1).max(120),
      }),
    )
    .max(MAX_KOPF)
    .catch([]),
  fuss: z.string().min(1).max(120).nullable().catch(null),
  qr: z.boolean().catch(false),
  wichtig: z
    .string()
    .regex(/^#[0-9a-f]{6}$/)
    .nullable()
    .catch(null),
  schriften: z
    .object({ titel: sha.nullable().catch(null), text: sha.nullable().catch(null) })
    .catch({ titel: null, text: null }),
  logo: z
    .object({
      original: sha,
      mime: z.enum(LOGO_MIMES),
      datei: sha.nullable(),
      fehler: z.string().max(300).nullable(),
    })
    .nullable()
    .catch(null),
});

/**
 * The logo: the uploaded file (`original`) and, once the worker has converted it, the image
 * (lossless WebP) the screens get (`datei`); `fehler` when it could not be read.
 */
export interface Logo {
  original: string;
  mime: LogoMime;
  datei: string | null;
  fehler: string | null;
}

export interface Darstellung {
  farben: string[];
  kopf: { sparte: string | null; links: string; rechts: string }[];
  fuss: string | null;
  /** QR code beside the web address (from 0.45.0) */
  qr: boolean;
  /** Colour of important foot texts (from 0.89.0); null = the token screen-important. */
  wichtig: string | null;
  schriften: Record<SchriftArt, string | null>;
  logo: Logo | null;
}

export const LEER: Darstellung = {
  farben: [],
  kopf: [],
  fuss: null,
  qr: false,
  wichtig: null,
  schriften: { titel: null, text: null },
  logo: null,
};

/** The stored look (defaults for anything missing or unreadable). */
export function lesen(wert: unknown): Darstellung {
  const r = gespeichert.safeParse(wert ?? {});
  return r.success ? r.data : LEER;
}

export async function darstellungLaden(c: Pick<PoolClient, 'query'>): Promise<Darstellung> {
  const r = await c.query<{ wert: unknown }>(
    'SELECT wert FROM einstellungen WHERE schluessel = $1',
    [SCHLUESSEL],
  );
  return lesen(r.rows[0]?.wert);
}

/** Relative luminance (WCAG 2.2). */
function luminanz(hex: string): number {
  const kanal = (i: number) => {
    const v = parseInt(hex.slice(i, i + 2), 16) / 255;
    return v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4;
  };
  return 0.2126 * kanal(1) + 0.7152 * kanal(3) + 0.0722 * kanal(5);
}

/** Contrast of a colour against the white ground of the templates. */
export function kontrastZuWeiss(hex: string): number {
  return 1.05 / (luminanz(hex) + 0.05);
}

/** Colour of important foot texts from the form: empty = default; white text has to be readable. */
export function wichtigAus(text: string): string | null {
  const t = text.trim().toLowerCase();
  if (!t) return null;
  const f = t.startsWith('#') ? t : `#${t}`;
  if (!/^#[0-9a-f]{6}$/.test(f)) {
    throw new DarstellungFehler(`„${t}“ ist keine Farbe. Schreib sie als #rrggbb.`);
  }
  if (kontrastZuWeiss(f) < 4.5) {
    throw new DarstellungFehler(
      `Weiße Schrift auf ${f} ist zu schwach (Kontrast ${kontrastZuWeiss(f).toFixed(1).replace('.', ',')} : 1, nötig 4,5 : 1). Nimm eine dunklere Farbe.`,
    );
  }
  return f === STANDARD_WICHTIG ? null : f;
}

/** Colours from the form: one per line or comma separated, #rrggbb, readable on white. */
export function farbenAus(text: string): string[] {
  const farben = text
    .split(/[\s,;]+/)
    .map((x) => x.trim().toLowerCase())
    .filter(Boolean)
    .map((x) => (x.startsWith('#') ? x : `#${x}`));
  if (farben.length > MAX_FARBEN) throw new DarstellungFehler(`Höchstens ${MAX_FARBEN} Farben.`);
  for (const f of farben) {
    if (!/^#[0-9a-f]{6}$/.test(f)) {
      throw new DarstellungFehler(`„${f}“ ist keine Farbe. Schreib sie als #rrggbb.`);
    }
    if (kontrastZuWeiss(f) < 4.5) {
      throw new DarstellungFehler(
        `${f} ist auf Weiß zu schwach (Kontrast ${kontrastZuWeiss(f).toFixed(1).replace('.', ',')} : 1, nötig 4,5 : 1). Nimm eine dunklere Farbe.`,
      );
    }
  }
  return [...new Set(farben)];
}

const kurz = (v: FormDataEntryValue | null, max: number, name: string): string | null => {
  const t = String(v ?? '')
    .replace(/\s+/g, ' ')
    .trim();
  if (t === '') return null;
  if (t.length > max) throw new DarstellungFehler(`${name} darf höchstens ${max} Zeichen haben.`);
  return t;
};

/** Brand lines from the form (rows sparte_i, links_i, rechts_i); empty rows are dropped. */
export function kopfAus(form: FormData): Darstellung['kopf'] {
  const kopf: Darstellung['kopf'] = [];
  for (let i = 0; i < MAX_KOPF; i++) {
    const links = kurz(form.get(`links_${i}`), 60, 'Das Wort links');
    const rechts = kurz(form.get(`rechts_${i}`), 120, 'Das Wort rechts');
    const sparte = kurz(form.get(`sparte_${i}`), 60, 'Die Sparte');
    if (!links && !rechts) continue;
    if (!links || !rechts) {
      throw new DarstellungFehler(
        `Zeile ${i + 1}: Gib links und rechts ein Wort an (oder lass beide leer).`,
      );
    }
    kopf.push({ sparte, links, rechts });
  }
  const spartenListe = kopf.map((k) => (k.sparte ?? '').toLowerCase());
  if (new Set(spartenListe).size !== spartenListe.length) {
    throw new DarstellungFehler('Jede Sparte (und „Allgemein“) nur einmal.');
  }
  return kopf;
}

export function fussAus(form: FormData): string | null {
  return kurz(form.get('fuss'), 120, 'Die Web-Adresse');
}

/** „QR-Code zeigen“: only with a web address. */
export function qrAus(form: FormData, fuss: string | null): boolean {
  const qr = form.get('qr') === 'ja';
  if (qr && !fuss) throw new DarstellungFehler('Für den QR-Code brauchst du eine Web-Adresse.');
  return qr;
}

/** A WOFF2 file: checked by its content, not its name. */
export function istWoff2(inhalt: Buffer): boolean {
  return inhalt.length > 48 && inhalt.subarray(0, 4).toString('latin1') === 'wOF2';
}

/**
 * Type of a logo file by its content: PNG and WebP by their signature, SVG as text starting
 * with an <svg> element (XML declaration and comments allowed). SVG with a DOCTYPE or entities
 * is refused (entity expansion); the worker renders SVG from memory, so it cannot load other
 * files,  and the screens only ever get the converted image.
 */
export function logoErkennen(inhalt: Buffer): LogoMime | null {
  if (inhalt.length < 12) return null;
  const png = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a];
  if (png.every((b, i) => inhalt[i] === b)) return 'image/png';
  if (
    inhalt.subarray(0, 4).toString('latin1') === 'RIFF' &&
    inhalt.subarray(8, 12).toString('latin1') === 'WEBP'
  ) {
    return 'image/webp';
  }
  const text = inhalt.toString('utf8').replace(/^\uFEFF/, '');
  if (/<!DOCTYPE|<!ENTITY/i.test(text)) return null;
  // Skip the XML declaration and comments step by step (no nested quantifiers: no ReDoS).
  let rest = text.trimStart();
  if (rest.startsWith('<?xml')) {
    const ende = rest.indexOf('?>');
    if (ende < 0) return null;
    rest = rest.slice(ende + 2).trimStart();
  }
  while (rest.startsWith('<!--')) {
    const ende = rest.indexOf('-->', 4);
    if (ende < 0) return null;
    rest = rest.slice(ende + 3).trimStart();
  }
  return /^<svg[\s>]/i.test(rest) ? 'image/svg+xml' : null;
}

async function speichernIntern(
  c: PoolClient,
  d: Darstellung,
  von: { id: string; anzeigename: string },
  ip: string | null,
  aktion: string,
): Promise<void> {
  await c.query(
    `INSERT INTO einstellungen (schluessel, wert, geaendert_am, geaendert_von)
     VALUES ($1, $2, now(), $3)
     ON CONFLICT (schluessel) DO UPDATE
       SET wert = EXCLUDED.wert, geaendert_am = now(), geaendert_von = EXCLUDED.geaendert_von`,
    [SCHLUESSEL, JSON.stringify(d), von.id],
  );
  await writeAudit(c, {
    benutzer: von,
    modul: 'darstellung',
    aktion,
    ergebnis: 'ok',
    ip,
  });
}

/** Saves colours, brand lines and web address; the fonts stay. */
export async function texteSpeichern(
  c: PoolClient,
  teil: Pick<Darstellung, 'farben' | 'kopf' | 'fuss' | 'qr'> &
    Partial<Pick<Darstellung, 'wichtig'>>,
  von: { id: string; anzeigename: string },
  ip: string | null,
): Promise<void> {
  const alt = await darstellungLaden(c);
  await speichernIntern(c, { ...alt, ...teil }, von, ip, 'geaendert');
}

/** Sets (sha) or removes (null) a font; the file is already in the store and `dateien`. */
export async function schriftSetzen(
  c: PoolClient,
  art: SchriftArt,
  datei: { sha256: string; groesse: number } | null,
  von: { id: string; anzeigename: string },
  ip: string | null,
): Promise<void> {
  if (datei) {
    await c.query(
      `INSERT INTO dateien (sha256, mime, groesse) VALUES ($1, 'font/woff2', $2)
       ON CONFLICT (sha256) DO NOTHING`,
      [datei.sha256, datei.groesse],
    );
  }
  const alt = await darstellungLaden(c);
  await speichernIntern(
    c,
    { ...alt, schriften: { ...alt.schriften, [art]: datei?.sha256 ?? null } },
    von,
    ip,
    datei ? `schrift_${art}` : `schrift_${art}_entfernt`,
  );
}

/** Sets a new logo (to be converted by the worker) or removes it (null). */
export async function logoSetzen(
  c: PoolClient,
  datei: { sha256: string; mime: LogoMime } | null,
  von: { id: string; anzeigename: string },
  ip: string | null,
): Promise<void> {
  const alt = await darstellungLaden(c);
  const logo: Logo | null = datei
    ? { original: datei.sha256, mime: datei.mime, datei: null, fehler: null }
    : null;
  await speichernIntern(c, { ...alt, logo }, von, ip, datei ? 'logo' : 'logo_entfernt');
}
