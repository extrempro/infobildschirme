// Pairing of new players (spec 6.1, first pairing).
// 1. The agent shows a 6-character code and sends code, CSR and TPM device ID.
// 2. The IT enters the code and sets name, location, group and orientation.
// 3. The server signs the CSR (1 year); the agent fetches the certificate with its pickup token.
import { MONTAGEN, type Montage } from '../montage.ts';
import { createHmac, randomUUID } from 'node:crypto';
import type { Pool, PoolClient } from 'pg';
import { shortenIp, writeAudit } from './audit.ts';
import { randomToken, sha256 } from './auth/crypto.ts';
import { checkCsr, signDeviceCsr, type Ca } from './ca/ca.ts';

/** Codes expire after 15 minutes (spec 6.1). */
export const KOPPLUNG_MS = 15 * 60_000;
/** Without confusable characters (0/O, 1/I/L). */
export const CODE_ALPHABET = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';
const CODE_RE = new RegExp(`^[${CODE_ALPHABET}]{6}$`);
const KENNUNG_RE = /^[0-9a-f]{64}$/;

export class KopplungsFehler extends Error {
  readonly code:
    | 'code_ungueltig'
    | 'code_vergeben'
    | 'kennung_ungueltig'
    | 'csr'
    | 'nicht_gefunden'
    | 'gesperrt';
  constructor(code: KopplungsFehler['code'], message: string) {
    super(message);
    this.code = code;
  }
}

/** Upper case, spaces and dashes removed: „ab3-k7m“ → „AB3K7M“. */
export function normaliseCode(input: unknown): string {
  return typeof input === 'string' ? input.toUpperCase().replace(/[\s-]+/g, '') : '';
}

export function isValidCode(code: string): boolean {
  return CODE_RE.test(code);
}

/** HMAC with the app key: the code space is small, a plain hash could be tried out. */
export function codeHash(code: string, key: Buffer): Buffer {
  return createHmac('sha256', key).update(`kopplung:${code}`).digest();
}

/** Called by the agent (no login). Returns the token for fetching the certificate. */
export async function requestPairing(
  pool: Pool,
  input: { code: string; csr: string; geraetekennung: string; ip: string | null },
  key: Buffer,
): Promise<{ abholToken: string; gueltigBis: Date }> {
  const code = normaliseCode(input.code);
  if (!isValidCode(code))
    throw new KopplungsFehler('code_ungueltig', 'Der Code muss aus 6 erlaubten Zeichen bestehen.');
  const kennung = input.geraetekennung.toLowerCase();
  if (!KENNUNG_RE.test(kennung))
    throw new KopplungsFehler('kennung_ungueltig', 'Die Gerätekennung ist ungültig.');
  try {
    await checkCsr(input.csr);
  } catch (err) {
    throw new KopplungsFehler(
      'csr',
      err instanceof Error ? err.message : 'Ungültige Zertifikatsanfrage.',
    );
  }
  const abholToken = randomToken();
  try {
    await pool.query('SELECT kopplung_anfragen($1, $2, $3, $4, $5, $6)', [
      codeHash(code, key),
      sha256(abholToken),
      input.csr,
      kennung,
      shortenIp(input.ip),
      KOPPLUNG_MS / 1000,
    ]);
  } catch (err) {
    if ((err as { code?: string }).code === '42501') {
      throw new KopplungsFehler(
        'gesperrt',
        'Dieses Gerät ist gesperrt. Die IT muss die Sperre aufheben oder das Gerät tauschen.',
      );
    }
    if ((err as { code?: string }).code === '23505') {
      throw new KopplungsFehler(
        'code_vergeben',
        'Dieser Code ist gerade vergeben. Erzeuge einen neuen.',
      );
    }
    throw err;
  }
  return { abholToken, gueltigBis: new Date(Date.now() + KOPPLUNG_MS) };
}

export type Abholung =
  | { status: 'wartend' }
  | { status: 'abgelaufen' }
  | { status: 'abgelehnt' }
  | { status: 'bestaetigt'; zertifikat: string };

/** Agent polls with its pickup token; the certificate is handed out once. */
export async function pickup(pool: Pool, abholToken: string): Promise<Abholung | null> {
  if (!/^[A-Za-z0-9_-]{43}$/.test(abholToken)) return null;
  const { rows } = await pool.query<{
    status: string;
    zertifikat: string | null;
    abgelaufen: boolean;
  }>('SELECT status, zertifikat, abgelaufen FROM kopplung_abholen($1)', [sha256(abholToken)]);
  const r = rows[0];
  if (!r) return null;
  if (r.status === 'bestaetigt' && r.zertifikat)
    return { status: 'bestaetigt', zertifikat: r.zertifikat };
  if (r.status === 'wartend')
    return r.abgelaufen ? { status: 'abgelaufen' } : { status: 'wartend' };
  return { status: 'abgelehnt' };
}

export interface WartendeKopplung {
  id: string;
  geraetekennung: string;
  netz: string | null;
  erstellt_am: Date;
  laeuft_ab: Date;
}

/** Waiting pairing for a code (needs full access, RLS). */
export async function findWaiting(
  c: PoolClient,
  code: string,
  key: Buffer,
): Promise<WartendeKopplung | null> {
  const n = normaliseCode(code);
  if (!isValidCode(n)) return null;
  const { rows } = await c.query<WartendeKopplung>(
    `SELECT id, geraetekennung, netz, erstellt_am, laeuft_ab FROM kopplungen
      WHERE code_hash = $1 AND status = 'wartend' AND laeuft_ab > now()`,
    [codeHash(n, key)],
  );
  return rows[0] ?? null;
}

export interface KopplungsDaten {
  kopplungId: string;
  name: string;
  standortId: string;
  gruppeId: string;
  montage: Montage;
}

/**
 * IT confirms: creates the screen and the player, signs the CSR and stores the certificate
 * chain for pickup. Runs in the caller's transaction with full access.
 */
export async function confirmPairing(
  c: PoolClient,
  d: KopplungsDaten,
  ca: Ca,
  zwischenPem: string,
  von: { id: string; anzeigename: string },
  ip: string | null,
): Promise<{ bildschirmId: string; nummer: number }> {
  const k = await c.query<{ csr: string; geraetekennung: string }>(
    `SELECT csr, geraetekennung FROM kopplungen
      WHERE id = $1 AND status = 'wartend' AND laeuft_ab > now() FOR UPDATE`,
    [d.kopplungId],
  );
  const kopplung = k.rows[0];
  if (!kopplung)
    throw new KopplungsFehler(
      'nicht_gefunden',
      'Der Code ist abgelaufen. Lass am Gerät einen neuen anzeigen.',
    );

  const gruppe = await c.query<{ bereich_id: string }>(
    'SELECT bereich_id FROM gruppen WHERE id = $1',
    [d.gruppeId],
  );
  const bereichId = gruppe.rows[0]?.bereich_id;
  if (!bereichId) throw new KopplungsFehler('nicht_gefunden', 'Diese Gruppe gibt es nicht.');

  const b = await c.query<{ id: string; nummer: number }>(
    `INSERT INTO bildschirme (bereich_id, gruppe_id, standort_id, name, ausrichtung, drehung, aufloesung)
     VALUES ($1, $2, $3, $4, $5, $6, $7) RETURNING id, nummer`,
    [
      bereichId,
      d.gruppeId,
      d.standortId,
      d.name,
      MONTAGEN[d.montage].ausrichtung,
      MONTAGEN[d.montage].drehung,
      MONTAGEN[d.montage].ausrichtung === 'hoch' ? '1080x1920' : '1920x1080',
    ],
  );
  const bildschirm = b.rows[0]!;

  const playerId = randomUUID();
  const cert = await signDeviceCsr(ca, kopplung.csr, playerId);
  await c.query(
    `INSERT INTO player (id, bildschirm_id, geraetekennung, zertifikat_seriennummer, zertifikat_fingerabdruck, zertifikat_gueltig_bis)
     VALUES ($1, $2, $3, $4, $5, $6)`,
    [
      playerId,
      bildschirm.id,
      kopplung.geraetekennung,
      cert.seriennummer,
      cert.fingerabdruck,
      cert.gueltigBis,
    ],
  );
  await c.query(
    `UPDATE kopplungen SET status = 'bestaetigt', bildschirm_id = $2, player_id = $3, zertifikat = $4,
            bestaetigt_am = now(), bestaetigt_von = $5
      WHERE id = $1`,
    [d.kopplungId, bildschirm.id, playerId, cert.certPem + zwischenPem, von.id],
  );
  await writeAudit(c, {
    benutzer: von,
    bereichId,
    modul: 'bildschirme',
    aktion: 'gekoppelt',
    objekt: bildschirm.id,
    ergebnis: 'ok',
    details: {
      name: d.name,
      geraetekennung: kopplung.geraetekennung.slice(0, 12),
      zertifikat_seriennummer: cert.seriennummer,
      gueltig_bis: cert.gueltigBis.toISOString(),
    },
    ip,
  });
  return { bildschirmId: bildschirm.id, nummer: bildschirm.nummer };
}
