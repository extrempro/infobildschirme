// Distribution of image updates (spec 6.6, step 4): releases in rings, the target per screen
// for the manifest, and re-signing when the manifest certificate changes. Uploads and the
// admin pages follow in step 5; until then update-cli does it.
import type { Umschlag } from '@infobildschirme/manifest';
import type { Pool } from 'pg';
import type { Signierer } from '../manifest/signatur.ts';
import type { Art } from './agent-paket.ts';
import { updateSignieren } from './paket.ts';

/** Rings (spec 6.6): 0 staging device, 1 pilot, 2 all. */
export const RINGE = [0, 1, 2] as const;
export type Ring = (typeof RINGE)[number];

export interface Freigabe {
  version: string;
  /** Released up to and including this ring. */
  ring: Ring;
  umschlag: Umschlag;
}

/**
 * Orders versions like 0.9.0 < 0.10.0 < 0.10.1; a suffix (0.11.0-rc1) sorts before the
 * version without it. Not numeric parts compare as text.
 */
export function versionVergleich(a: string, b: string): number {
  const teile = (v: string) => {
    const [kern = '', zusatz] = v.split('-', 2) as [string, string | undefined];
    return { zahlen: kern.split('.'), zusatz };
  };
  const x = teile(a);
  const y = teile(b);
  for (let i = 0; i < Math.max(x.zahlen.length, y.zahlen.length); i++) {
    const p = x.zahlen[i] ?? '0';
    const q = y.zahlen[i] ?? '0';
    const np = /^\d+$/.test(p) ? Number(p) : NaN;
    const nq = /^\d+$/.test(q) ? Number(q) : NaN;
    const d = !isNaN(np) && !isNaN(nq) ? np - nq : p.localeCompare(q);
    if (d !== 0) return Math.sign(d);
  }
  if (x.zusatz === y.zusatz) return 0;
  if (x.zusatz === undefined) return 1;
  if (y.zusatz === undefined) return -1;
  return Math.sign(x.zusatz.localeCompare(y.zusatz));
}

/** Target of a screen in `ring`: the highest version released for it, or null. */
export function zielFuer(freigaben: readonly Freigabe[], ring: number): Freigabe | null {
  let ziel: Freigabe | null = null;
  for (const f of freigaben) {
    if (f.ring < ring) continue;
    if (!ziel || versionVergleich(f.version, ziel.version) > 0) ziel = f;
  }
  return ziel;
}

/** First image that can run agent packages; older player UIs reject a manifest naming one. */
export const AGENT_UPDATE_AB = '0.135.0';

/**
 * Agent package for a screen in `ring`: the highest released one, if the image (its release
 * version, null = unknown) can run it and neither it nor the released image brings an equally
 * new agent anyway.
 */
export function agentZielFuer(
  pakete: readonly Freigabe[],
  images: readonly Freigabe[],
  ring: number,
  image: string | null,
): Freigabe | null {
  if (!image || versionVergleich(image, AGENT_UPDATE_AB) < 0) return null;
  const ziel = zielFuer(pakete, ring);
  if (!ziel || versionVergleich(ziel.version, image) <= 0) return null;
  const neu = zielFuer(images, ring);
  return neu && versionVergleich(neu.version, ziel.version) >= 0 ? null : ziel;
}

/**
 * Released updates of one kind for the manifests. An envelope signed with an older manifest certificate
 * is signed again (same content and time), so it stays valid after the renewal.
 */
export async function freigabenLaden(
  pool: Pool,
  signierer: Signierer,
  art: Art = 'image',
): Promise<Freigabe[]> {
  const { rows } = await pool.query<{
    id: string;
    version: string;
    ring: Ring;
    umschlag: Umschlag;
  }>('SELECT id, version, ring, umschlag FROM image_updates WHERE art = $1 AND ring IS NOT NULL', [
    art,
  ]);
  const freigaben: Freigabe[] = [];
  for (const r of rows) {
    let umschlag = r.umschlag;
    if (umschlag.zertifikat !== signierer.zertifikat) {
      umschlag = updateSignieren(umschlag.inhalt, signierer, new Date(umschlag.erstellt_am));
      await pool.query('UPDATE image_updates SET umschlag = $2 WHERE id = $1', [r.id, umschlag]);
    }
    freigaben.push({ version: r.version, ring: r.ring, umschlag });
  }
  return freigaben;
}
