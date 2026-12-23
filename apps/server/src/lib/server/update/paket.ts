// Image update packages (spec 6.6): build.sh --update writes system partition (zstd), kernel
// package and inhalt.json; the server checks everything and signs the content like a
// manifest. The player checks the signature against the root CA in its image (agent,
// package update) and writes the package into its free system partition.
import { createHash, X509Certificate } from 'node:crypto';
import { createReadStream } from 'node:fs';
import { lstat, readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { Transform, Writable } from 'node:stream';
import { pipeline } from 'node:stream/promises';
import { createZstdDecompress } from 'node:zlib';
import { z } from 'zod';
import { istReleaseVersion, versionFehler } from '../../update-live.ts';
import type { Signierer } from '../manifest/signatur.ts';

export const SYSTEM_DATEI = 'system.raw.zst';
export const KERNEL_DATEI = 'kernel.efi';
/** Secure Boot certificate the image was signed with (optional, 0.126.0; not signed content). */
export const SECURE_BOOT_DATEI = 'secure-boot.pem';
export const MAX_SECURE_BOOT = 16 * 1024;
/** Largest system image (partitions have 6 GB); same limit as the agent. */
export const MAX_SYSTEM = 8 * 1024 ** 3;
const MAX_KERNEL = 512 * 1024 ** 2;

export const sha = z.string().regex(/^[0-9a-f]{64}$/);
export const groesse = (max: number) => z.number().int().positive().max(max);
/**
 * Part of the partition name on the player (at most 13 characters). Only three numbers, although
 * the player accepts more: others could not be compared for „Jetzt einspielen“ (0.140.0).
 */
export const versionSchema = z.string().refine(istReleaseVersion);

export const updateInhaltSchema = z.strictObject({
  art: z.literal('infobildschirme-update'),
  version: versionSchema,
  system: z.strictObject({
    datei: z.literal(SYSTEM_DATEI),
    sha256: sha,
    groesse: groesse(MAX_SYSTEM),
    entpackt_sha256: sha,
    entpackt_groesse: groesse(MAX_SYSTEM),
  }),
  kernel: z.strictObject({
    datei: z.literal(KERNEL_DATEI),
    sha256: sha,
    groesse: groesse(MAX_KERNEL),
  }),
  /** Build time (from 0.139.0); not part of the signed content, players read that strictly. */
  gebaut_am: z.iso.datetime().optional(),
});
export type UpdateInhalt = Omit<z.infer<typeof updateInhaltSchema>, 'gebaut_am'>;

export interface UpdateUmschlag {
  version: string;
  erstellt_am: string;
  inhalt: string;
  signatur: string;
  zertifikat: string;
}

export class PaketFehler extends Error {}

/** Counts and hashes what flows through; more than max bytes is an error. */
class Zaehler extends Writable {
  readonly hash = createHash('sha256');
  bytes = 0;
  private readonly max: number;
  constructor(max: number) {
    super();
    this.max = max;
  }
  override _write(chunk: Buffer, _enc: BufferEncoding, done: (err?: Error) => void) {
    this.bytes += chunk.length;
    if (this.bytes > this.max) return done(new PaketFehler('Datei ist größer als angegeben'));
    this.hash.update(chunk);
    done();
  }
}

/** Path of a regular file in the package folder. */
export async function datei(ordner: string, name: string): Promise<string> {
  const pfad = join(ordner, name);
  const st = await lstat(pfad).catch(() => null);
  if (!st?.isFile()) throw new PaketFehler(`${name} fehlt oder ist keine Datei`);
  return pfad;
}

/** Checks size and checksum of what comes out of `quelle` after the given steps. */
export async function pruefen(
  quelle: NodeJS.ReadableStream,
  stufen: Transform[],
  name: string,
  erwartet: { sha256: string; groesse: number },
) {
  const z = new Zaehler(erwartet.groesse);
  await pipeline([quelle, ...stufen, z]);
  if (z.bytes !== erwartet.groesse) {
    throw new PaketFehler(`${name}: ${z.bytes} statt ${erwartet.groesse} Bytes`);
  }
  if (z.hash.digest('hex') !== erwartet.sha256) {
    throw new PaketFehler(`${name}: Prüfsumme stimmt nicht`);
  }
}

/** Reads inhalt.json from a package folder; the schema decides what is allowed. */
export async function inhaltLesen<T>(ordner: string, schema: z.ZodType<T>): Promise<T> {
  const roh = await readFile(await datei(ordner, 'inhalt.json'), 'utf8');
  let json: unknown;
  try {
    json = JSON.parse(roh);
  } catch {
    throw new PaketFehler('inhalt.json ist kein JSON');
  }
  const version = (json as { version?: unknown } | null)?.version;
  if (typeof version === 'string' && !istReleaseVersion(version)) {
    throw new PaketFehler(versionFehler(version.slice(0, 40)));
  }
  const p = schema.safeParse(json);
  if (!p.success) {
    const feld = p.error.issues[0]?.path.join('.') || 'inhalt.json';
    throw new PaketFehler(`inhalt.json: ${feld} ist ungültig`);
  }
  return p.data;
}

/**
 * Reads inhalt.json from a package folder and checks both files, the system image also
 * unpacked. Returns the content, the text to sign (canonical JSON) and the build time.
 */
export async function paketPruefen(
  ordner: string,
): Promise<{ inhalt: UpdateInhalt; text: string; gebautAm: string | null }> {
  const { gebaut_am, ...inhalt } = await inhaltLesen(ordner, updateInhaltSchema);
  const system = await datei(ordner, SYSTEM_DATEI);
  await pruefen(createReadStream(system), [], SYSTEM_DATEI, inhalt.system);
  try {
    await pruefen(createReadStream(system), [createZstdDecompress()], 'entpacktes System', {
      sha256: inhalt.system.entpackt_sha256,
      groesse: inhalt.system.entpackt_groesse,
    });
  } catch (err) {
    if (err instanceof PaketFehler) throw err;
    throw new PaketFehler(`${SYSTEM_DATEI} lässt sich nicht entpacken`);
  }
  await pruefen(
    createReadStream(await datei(ordner, KERNEL_DATEI)),
    [],
    KERNEL_DATEI,
    inhalt.kernel,
  );
  return { inhalt, text: JSON.stringify(inhalt), gebautAm: gebaut_am ?? null };
}

/** What the admin UI shows of the Secure Boot certificate of an update (0.126.0). */
export interface SecureBootZertifikat {
  /** Common name of the subject, if any. */
  name: string | null;
  /** End of validity (ISO). */
  gueltig_bis: string;
  /** SHA-256 over the certificate (DER), lowercase hex like openssl without colons. */
  fingerabdruck: string;
}

/**
 * Reads secure-boot.pem from a package folder: null without the file (unsigned image or built
 * before 0.126.0). Only a single certificate is accepted, never a private key.
 */
export async function secureBootLesen(ordner: string): Promise<SecureBootZertifikat | null> {
  const st = await lstat(join(ordner, SECURE_BOOT_DATEI)).catch(() => null);
  if (!st) return null;
  if (!st.isFile() || st.size > MAX_SECURE_BOOT) {
    throw new PaketFehler(`${SECURE_BOOT_DATEI} ist keine gültige Datei`);
  }
  const text = await readFile(join(ordner, SECURE_BOOT_DATEI), 'utf8');
  if (/PRIVATE KEY/.test(text)) {
    throw new PaketFehler(
      `${SECURE_BOOT_DATEI} enthält einen Schlüssel – nur das Zertifikat gehört ins Paket`,
    );
  }
  const bloecke = text.match(/-----BEGIN CERTIFICATE-----/g)?.length ?? 0;
  let z: X509Certificate;
  try {
    if (bloecke !== 1) throw new Error('nicht genau ein Zertifikat');
    z = new X509Certificate(text);
  } catch {
    throw new PaketFehler(`${SECURE_BOOT_DATEI} ist kein Zertifikat`);
  }
  const cn = /(?:^|\n)CN=([^\n]*)/.exec(z.subject)?.[1]?.trim() ?? null;
  return {
    name: cn ? cn.slice(0, 200) : null,
    gueltig_bis: new Date(z.validTo).toISOString(),
    fingerabdruck: createHash('sha256').update(z.raw).digest('hex'),
  };
}

/** Signed envelope (update.json), same form as the manifest (spec 6.7). */
export function updateSignieren(
  text: string,
  signierer: Signierer,
  jetzt = new Date(),
): UpdateUmschlag {
  return {
    version: createHash('sha256').update(text, 'utf8').digest('hex').slice(0, 32),
    erstellt_am: jetzt.toISOString(),
    inhalt: text,
    signatur: signierer.signieren(text),
    zertifikat: signierer.zertifikat,
  };
}
