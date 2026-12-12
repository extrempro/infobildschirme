// Media processing in the worker (spec 7.1): images into landscape and portrait crops around
// the focal point, videos without sound into H.264 in at most 1080p. Only the worker calls
// this; ffmpeg runs without a shell and with fixed arguments.
import { spawn } from 'node:child_process';
import { readFile, rm } from 'node:fs/promises';
import { join } from 'node:path';
import sharp, { type Metadata, type Sharp } from 'sharp';
import { arbeitsordner, dateiPfad, dateiUebernehmen, speichern } from './ablage.ts';

export const BILDSCHIRM = {
  quer: { breite: 1920, hoehe: 1080 },
  hoch: { breite: 1080, hoehe: 1920 },
} as const;
export const VORSCHAU_PX = 480;
/** Longest accepted video (seconds). */
export const VIDEO_MAX_S = 30 * 60;
const VIDEO_TIMEOUT_MS = 3 * 60 * 60 * 1000;

/** Error with a message for the editors (shown in the UI, no raw tool output). */
export class MedienFehler extends Error {}

export interface Variante {
  art: 'quer' | 'hoch' | 'vorschau';
  sha256: string;
  mime: string;
  groesse: number;
  breite: number;
  hoehe: number;
  dauer_ms: number | null;
}

export interface Ergebnis {
  original: { breite: number; hoehe: number; dauer_ms: number | null };
  varianten: Variante[];
}

/**
 * Crop window for a cover fit: scale the source so it fills the target, then place the
 * window so the focal point is as central as possible without leaving the image.
 */
export function ausschnitt(
  quelle: { breite: number; hoehe: number },
  ziel: { breite: number; hoehe: number },
  fokus: { x: number; y: number },
): { breite: number; hoehe: number; links: number; oben: number } {
  const faktor = Math.max(ziel.breite / quelle.breite, ziel.hoehe / quelle.hoehe);
  const breite = Math.max(ziel.breite, Math.round(quelle.breite * faktor));
  const hoehe = Math.max(ziel.hoehe, Math.round(quelle.hoehe * faktor));
  const klemmen = (v: number, max: number) => Math.min(Math.max(Math.round(v), 0), max);
  return {
    breite,
    hoehe,
    links: klemmen(fokus.x * breite - ziel.breite / 2, breite - ziel.breite),
    oben: klemmen(fokus.y * hoehe - ziel.hoehe / 2, hoehe - ziel.hoehe),
  };
}

async function webp(root: string, bild: Sharp, art: Variante['art']): Promise<Variante> {
  const { data, info } = await bild.webp({ quality: 82, effort: 4 }).toBuffer({
    resolveWithObject: true,
  });
  const sha256 = await speichern(root, data);
  return {
    art,
    sha256,
    mime: 'image/webp',
    groesse: data.length,
    breite: info.width,
    hoehe: info.height,
    dauer_ms: null,
  };
}

export async function bildUmrechnen(
  root: string,
  original: string,
  fokus: { x: number; y: number },
): Promise<Ergebnis> {
  const pfad = dateiPfad(root, original);
  let meta: Metadata;
  try {
    // autoOrient applies the EXIF orientation, so width and height are as displayed.
    meta = await sharp(pfad, { failOn: 'error' }).autoOrient().metadata();
  } catch {
    throw new MedienFehler('Das Bild lässt sich nicht lesen. Speichere es als JPEG oder PNG neu.');
  }
  const breite = meta.autoOrient?.width ?? meta.width;
  const hoehe = meta.autoOrient?.height ?? meta.height;
  if (!breite || !hoehe) throw new MedienFehler('Das Bild hat keine Größe.');
  const quelle = { breite, hoehe };
  const varianten: Variante[] = [];
  for (const art of ['quer', 'hoch'] as const) {
    const ziel = BILDSCHIRM[art];
    const a = ausschnitt(quelle, ziel, fokus);
    const bild = sharp(pfad)
      .autoOrient()
      .resize(a.breite, a.hoehe, { fit: 'fill' })
      .extract({ left: a.links, top: a.oben, width: ziel.breite, height: ziel.hoehe });
    varianten.push(await webp(root, bild, art));
  }
  const vorschau = sharp(pfad)
    .autoOrient()
    .resize(VORSCHAU_PX, VORSCHAU_PX, { fit: 'inside', withoutEnlargement: true });
  varianten.push(await webp(root, vorschau, 'vorschau'));
  return { original: { breite, hoehe, dauer_ms: null }, varianten };
}

/** Longer side of the logo image: sharp enough for the head of the templates on 4K screens. */
export const LOGO_PX = 1024;

/**
 * The logo as a lossless WebP with transparency (the format the screens already take), at most LOGO_PX on the longer side. SVG is rendered
 * from memory (no base path, so it cannot pull in other files) at a density that gives
 * LOGO_PX; raster files are only scaled down.
 */
export async function logoUmrechnen(
  root: string,
  original: string,
  mime: string,
): Promise<{ sha256: string; groesse: number; breite: number; hoehe: number }> {
  const svg = mime === 'image/svg+xml';
  let eingabe: Buffer | string = dateiPfad(root, original);
  let density: number | undefined;
  try {
    if (svg) {
      eingabe = await readFile(eingabe);
      const meta = await sharp(eingabe, { failOn: 'error' }).metadata();
      if (!meta.width || !meta.height) throw new Error('ohne Größe');
      // twice the size, so the logo stays sharp after cutting off its margin
      density = Math.min(2400, Math.max(1, (2 * 72 * LOGO_PX) / Math.max(meta.width, meta.height)));
    }
    // Transparent (or single-colour) margins are cut off first, so every logo fills the height
    // the templates give it (from 0.59.0). An image without such a margin stays as it is.
    const gerendert = await sharp(eingabe, { failOn: 'error', density }).png().toBuffer();
    let beschnitten = gerendert;
    try {
      beschnitten = await sharp(gerendert).trim({ threshold: 1 }).png().toBuffer();
    } catch {
      // nothing to cut off (e.g. a uniform image)
    }
    const { data, info } = await sharp(beschnitten)
      .resize(LOGO_PX, LOGO_PX, { fit: 'inside', withoutEnlargement: !svg })
      .webp({ lossless: true })
      .toBuffer({ resolveWithObject: true });
    const sha256 = await speichern(root, data);
    return { sha256, groesse: data.length, breite: info.width, hoehe: info.height };
  } catch {
    throw new MedienFehler(
      svg
        ? 'Das SVG lässt sich nicht darstellen. Speichere es als einfaches SVG oder als PNG neu.'
        : 'Das Logo lässt sich nicht lesen. Speichere es als PNG neu.',
    );
  }
}

function ausfuehren(befehl: string, args: string[], timeoutMs: number): Promise<string> {
  return new Promise((resolve, reject) => {
    const kind = spawn(befehl, args, { stdio: ['ignore', 'pipe', 'pipe'] });
    let aus = '';
    let fehler = '';
    kind.stdout.on('data', (d: Buffer) => {
      if (aus.length < 1_000_000) aus += d.toString();
    });
    kind.stderr.on('data', (d: Buffer) => {
      fehler = (fehler + d.toString()).slice(-4000);
    });
    const timer = setTimeout(() => kind.kill('SIGKILL'), timeoutMs);
    kind.on('error', (err) => {
      clearTimeout(timer);
      reject(err);
    });
    kind.on('close', (code) => {
      clearTimeout(timer);
      if (code === 0) resolve(aus);
      else
        reject(
          new Error(`${befehl} beendet mit ${code}: ${fehler.trim().split('\n').pop() ?? ''}`),
        );
    });
  });
}

interface Probe {
  breite: number;
  hoehe: number;
  dauer_ms: number;
}

/** Reads size (as displayed, i.e. with rotation) and length of the first video stream. */
export async function videoPruefen(pfad: string): Promise<Probe> {
  let roh: string;
  try {
    roh = await ausfuehren(
      'ffprobe',
      ['-v', 'error', '-print_format', 'json', '-show_streams', '-show_format', pfad],
      60_000,
    );
  } catch {
    throw new MedienFehler('Das Video lässt sich nicht lesen. Exportiere es als MP4 (H.264) neu.');
  }
  const daten = JSON.parse(roh) as {
    streams?: {
      codec_type?: string;
      width?: number;
      height?: number;
      duration?: string;
      side_data_list?: { rotation?: number }[];
      tags?: { rotate?: string };
    }[];
    format?: { duration?: string };
  };
  const video = daten.streams?.find((s) => s.codec_type === 'video');
  if (!video?.width || !video.height) throw new MedienFehler('Die Datei enthält kein Video.');
  const sekunden = Number(video.duration ?? daten.format?.duration);
  if (!Number.isFinite(sekunden) || sekunden <= 0) {
    throw new MedienFehler('Die Länge des Videos ist unbekannt. Exportiere es neu.');
  }
  if (sekunden > VIDEO_MAX_S) {
    throw new MedienFehler(`Das Video ist länger als ${VIDEO_MAX_S / 60} Minuten. Kürze es.`);
  }
  const drehung = Math.abs(
    Number(
      video.side_data_list?.find((s) => s.rotation !== undefined)?.rotation ??
        video.tags?.rotate ??
        0,
    ),
  );
  const gedreht = drehung === 90 || drehung === 270;
  return {
    breite: gedreht ? video.height : video.width,
    hoehe: gedreht ? video.width : video.height,
    dauer_ms: Math.round(sekunden * 1000),
  };
}

/** ffmpeg arguments for the playback format: H.264, no sound, no metadata. */
function videoArgumente(eingang: string, filter: string, ziel: string): string[] {
  return [
    '-nostdin',
    '-hide_banner',
    '-v',
    'error',
    '-i',
    eingang,
    '-map',
    '0:v:0',
    '-an',
    '-sn',
    '-dn',
    '-map_metadata',
    '-1',
    '-vf',
    filter,
    '-fpsmax',
    '60',
    '-c:v',
    'libx264',
    '-preset',
    'medium',
    '-crf',
    '20',
    '-profile:v',
    'high',
    '-pix_fmt',
    'yuv420p',
    '-movflags',
    '+faststart',
    ziel,
  ];
}

/** Filter for the portrait cut of a landscape video around the focal point (spec 7.5). */
export function hochFilter(
  quelle: { breite: number; hoehe: number },
  fokus: { x: number; y: number },
): string {
  const a = ausschnitt(quelle, BILDSCHIRM.hoch, fokus);
  const gerade = (n: number) => n - (n % 2);
  const { breite, hoehe } = BILDSCHIRM.hoch;
  const b = Math.max(gerade(a.breite), breite);
  const h = Math.max(gerade(a.hoehe), hoehe);
  // Rounding down to even sizes may leave the cut 1 px outside: keep it inside the frame.
  const links = Math.min(Math.max(a.links, 0), b - breite);
  const oben = Math.min(Math.max(a.oben, 0), h - hoehe);
  return `scale=${b}:${h},crop=${breite}:${hoehe}:${links}:${oben}`;
}

/**
 * A video in its own format; with `hochAusschnitt` a landscape video also gets a portrait
 * cut around the focal point (campaigns with „Ausschnitt“).
 */
export async function videoUmrechnen(
  root: string,
  original: string,
  hochAusschnitt: { x: number; y: number } | null = null,
): Promise<Ergebnis> {
  const quelle = await videoPruefen(dateiPfad(root, original));
  const art = quelle.hoehe > quelle.breite ? 'hoch' : 'quer';
  const box = BILDSCHIRM[art];
  const ordner = await arbeitsordner(root);
  try {
    const ziel = join(ordner, 'video.mp4');
    try {
      await ausfuehren(
        'ffmpeg',
        [
          '-nostdin',
          '-hide_banner',
          '-v',
          'error',
          '-i',
          dateiPfad(root, original),
          '-map',
          '0:v:0',
          '-an',
          '-sn',
          '-dn',
          '-map_metadata',
          '-1',
          '-vf',
          `scale='min(${box.breite},iw)':'min(${box.hoehe},ih)':force_original_aspect_ratio=decrease:force_divisible_by=2`,
          '-fpsmax',
          '60',
          '-c:v',
          'libx264',
          '-preset',
          'medium',
          '-crf',
          '20',
          '-profile:v',
          'high',
          '-pix_fmt',
          'yuv420p',
          '-movflags',
          '+faststart',
          ziel,
        ],
        VIDEO_TIMEOUT_MS,
      );
    } catch {
      throw new MedienFehler(
        'Das Video ließ sich nicht umrechnen. Exportiere es als MP4 (H.264) neu.',
      );
    }
    const fertig = await videoPruefen(ziel);
    const bild = join(ordner, 'vorschau.png');
    const zeitpunkt = Math.min(1, fertig.dauer_ms / 2000).toFixed(2);
    await ausfuehren(
      'ffmpeg',
      ['-nostdin', '-v', 'error', '-ss', zeitpunkt, '-i', ziel, '-frames:v', '1', bild],
      60_000,
    );
    const vorschau = await webp(
      root,
      sharp(bild).resize(VORSCHAU_PX, VORSCHAU_PX, { fit: 'inside', withoutEnlargement: true }),
      'vorschau',
    );
    const { sha256, groesse } = await dateiUebernehmen(root, ziel);
    const varianten: Variante[] = [
      {
        art,
        sha256,
        mime: 'video/mp4',
        groesse,
        breite: fertig.breite,
        hoehe: fertig.hoehe,
        dauer_ms: fertig.dauer_ms,
      },
      vorschau,
    ];
    if (hochAusschnitt && art === 'quer') {
      const hochZiel = join(ordner, 'hoch.mp4');
      try {
        await ausfuehren(
          'ffmpeg',
          videoArgumente(dateiPfad(root, original), hochFilter(quelle, hochAusschnitt), hochZiel),
          VIDEO_TIMEOUT_MS,
        );
      } catch {
        throw new MedienFehler('Der Ausschnitt im Hochformat ließ sich nicht rechnen.');
      }
      const h = await videoPruefen(hochZiel);
      const d = await dateiUebernehmen(root, hochZiel);
      varianten.push({
        art: 'hoch',
        sha256: d.sha256,
        mime: 'video/mp4',
        groesse: d.groesse,
        breite: h.breite,
        hoehe: h.hoehe,
        dauer_ms: h.dauer_ms,
      });
    }
    return { original: quelle, varianten };
  } finally {
    await rm(ordner, { recursive: true, force: true });
  }
}
