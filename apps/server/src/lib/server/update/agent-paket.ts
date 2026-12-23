// Agent packages (spec 6.6, agent updates without the operating system): agent and player UI
// as one archive. The player unpacks it as root; the server checks the same rules before it
// signs, so a broken package never reaches a screen (agent, package agentpaket).
import { createReadStream } from 'node:fs';
import { readdir } from 'node:fs/promises';
import { Writable } from 'node:stream';
import { pipeline } from 'node:stream/promises';
import { createGunzip } from 'node:zlib';
import { z } from 'zod';
import {
  datei,
  groesse,
  inhaltLesen,
  KERNEL_DATEI,
  MAX_SECURE_BOOT,
  MAX_SYSTEM,
  PaketFehler,
  paketPruefen,
  pruefen,
  SECURE_BOOT_DATEI,
  secureBootLesen,
  sha,
  SYSTEM_DATEI,
  versionSchema,
  type SecureBootZertifikat,
} from './paket.ts';
import { tarKopf, TAR_BLOCK } from './tar.ts';

/** Kinds of updates: the whole system, or only the agent with its UI. */
export const ARTEN = ['image', 'agent'] as const;
export type Art = (typeof ARTEN)[number];

export const AGENT_DATEI = 'agent.tar.gz';
/** Same limits as the player (agentpaket: maxPaket, maxEntpackt, maxDateien). */
export const MAX_AGENT = 256 * 1024 ** 2;
const MAX_ENTPACKT = 512 * 1024 ** 2;
const MAX_DATEIEN = 5000;
const PROGRAMM = 'infobildschirme-agent';
const STARTSEITE = 'player/index.html';

export const agentInhaltSchema = z.strictObject({
  art: z.literal('infobildschirme-agent-update'),
  // names a folder on the player: never „.“ or „..“
  version: versionSchema.refine((v) => /[^.]/.test(v)),
  /** Interface number of the image the package needs at least (os-image: basis). */
  basis: z.number().int().min(1).max(1_000_000),
  paket: z.strictObject({
    datei: z.literal(AGENT_DATEI),
    sha256: sha,
    groesse: groesse(MAX_AGENT),
  }),
});
export type AgentInhalt = z.infer<typeof agentInhaltSchema>;

/** Reads the entries of an unpacked tar stream without storing the files. */
class ArchivLeser extends Writable {
  private kopf = Buffer.alloc(0);
  private rest = 0;
  private gelesen = 0;
  private entpackt = 0;
  private eintraege = 0;
  private fertig = false;
  readonly dateien = new Set<string>();

  override _write(chunk: Buffer, _enc: BufferEncoding, done: (err?: Error) => void) {
    try {
      this.lesen(chunk);
      done();
    } catch (err) {
      done(err as Error);
    }
  }
  override _final(done: (err?: Error) => void) {
    done(this.fertig ? undefined : new PaketFehler(`${AGENT_DATEI} ist unvollständig`));
  }

  private lesen(chunk: Buffer) {
    // Also bounds what follows the end of the archive (a few MB may unpack to many GB).
    this.gelesen += chunk.length;
    if (this.gelesen > 2 * MAX_ENTPACKT)
      throw new PaketFehler(`${AGENT_DATEI} ist entpackt zu groß`);
    let pos = 0;
    while (pos < chunk.length && !this.fertig) {
      if (this.rest > 0) {
        const n = Math.min(this.rest, chunk.length - pos);
        this.rest -= n;
        pos += n;
        continue;
      }
      const n = Math.min(TAR_BLOCK - this.kopf.length, chunk.length - pos);
      this.kopf = Buffer.concat([this.kopf, chunk.subarray(pos, pos + n)]);
      pos += n;
      if (this.kopf.length < TAR_BLOCK) return;
      const k = tarKopf(this.kopf);
      this.kopf = Buffer.alloc(0);
      if (!k) this.fertig = true;
      else this.eintrag(k);
    }
  }

  private eintrag(k: { name: string; typ: string; groesse: number }) {
    if (++this.eintraege > MAX_DATEIEN) {
      throw new PaketFehler(`${AGENT_DATEI} enthält zu viele Dateien`);
    }
    if (k.typ === '5') return; // folders come with their files
    const teile = k.name.split('/');
    const erlaubt = k.name === PROGRAMM || (teile[0] === 'player' && teile.length > 1);
    if (
      (k.typ !== '0' && k.typ !== '\0') ||
      !erlaubt ||
      teile.some((t) => t === '' || t === '.' || t === '..') ||
      this.dateien.has(k.name)
    ) {
      throw new PaketFehler(`${AGENT_DATEI}: unerwarteter Eintrag „${k.name}“`);
    }
    this.entpackt += k.groesse;
    if (this.entpackt > MAX_ENTPACKT) throw new PaketFehler(`${AGENT_DATEI} ist entpackt zu groß`);
    this.dateien.add(k.name);
    this.rest = Math.ceil(k.groesse / TAR_BLOCK) * TAR_BLOCK;
  }
}

/** Checks inhalt.json and the archive of an agent package folder; returns the text to sign. */
export async function agentPaketPruefen(
  ordner: string,
): Promise<{ inhalt: AgentInhalt; text: string }> {
  const inhalt = await inhaltLesen(ordner, agentInhaltSchema);
  const pfad = await datei(ordner, AGENT_DATEI);
  await pruefen(createReadStream(pfad), [], AGENT_DATEI, inhalt.paket);
  const leser = new ArchivLeser();
  try {
    await pipeline(createReadStream(pfad), createGunzip(), leser);
  } catch (err) {
    if (err instanceof PaketFehler) throw err;
    throw new PaketFehler(`${AGENT_DATEI} lässt sich nicht entpacken`);
  }
  for (const name of [PROGRAMM, STARTSEITE]) {
    if (!leser.dateien.has(name)) throw new PaketFehler(`${AGENT_DATEI}: „${name}“ fehlt`);
  }
  return { inhalt, text: JSON.stringify(inhalt) };
}

const DATEIEN: Record<Art, readonly string[]> = {
  image: ['inhalt.json', SYSTEM_DATEI, KERNEL_DATEI, SECURE_BOOT_DATEI],
  agent: ['inhalt.json', AGENT_DATEI],
};

/** Files an uploaded package may contain with their size limits (both kinds). */
export const PAKET_DATEIEN = new Map([
  ['inhalt.json', 64 * 1024],
  [SYSTEM_DATEI, MAX_SYSTEM],
  [KERNEL_DATEI, 512 * 1024 * 1024],
  [SECURE_BOOT_DATEI, MAX_SECURE_BOOT],
  [AGENT_DATEI, MAX_AGENT],
]);
/** Which of them a package needs depends on its kind (paketLesen). */
export const PAKET_OPTIONAL = new Set(
  [...PAKET_DATEIEN.keys()].filter((name) => name !== 'inhalt.json'),
);

export interface GelesenesPaket {
  art: Art;
  version: string;
  /** Text to sign (canonical JSON). */
  text: string;
  /** Files for the media store. */
  dateien: { name: string; sha256: string }[];
  secureBoot: SecureBootZertifikat | null;
  /** Build time of an image (ISO); null = agent package or built before 0.139.0. */
  gebautAm: string | null;
}

/** Reads and checks a package folder of either kind; inhalt.json says which one it is. */
export async function paketLesen(ordner: string): Promise<GelesenesPaket> {
  const { art: kennung } = await inhaltLesen(ordner, z.looseObject({ art: z.string() }));
  const art: Art = kennung === 'infobildschirme-agent-update' ? 'agent' : 'image';
  for (const name of await readdir(ordner)) {
    if (PAKET_DATEIEN.has(name) && !DATEIEN[art].includes(name)) {
      throw new PaketFehler(`„${name}“ gehört nicht in dieses Paket`);
    }
  }
  if (art === 'agent') {
    const { inhalt, text } = await agentPaketPruefen(ordner);
    return {
      art,
      version: inhalt.version,
      text,
      dateien: [{ name: AGENT_DATEI, sha256: inhalt.paket.sha256 }],
      secureBoot: null,
      gebautAm: null,
    };
  }
  const { inhalt, text, gebautAm } = await paketPruefen(ordner);
  return {
    art,
    version: inhalt.version,
    text,
    dateien: [
      { name: SYSTEM_DATEI, sha256: inhalt.system.sha256 },
      { name: KERNEL_DATEI, sha256: inhalt.kernel.sha256 },
    ],
    secureBoot: await secureBootLesen(ordner),
    gebautAm,
  };
}

/** „Update 0.136.0“ or „Agent-Update 0.136.0“ for messages. */
export function updateName(art: Art, version: string): string {
  return `${art === 'agent' ? 'Agent-Update' : 'Update'} ${version}`;
}
