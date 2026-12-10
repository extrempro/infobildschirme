// Life cycle of a player's device (spec 6.1): automatic renewal of the device certificate,
// pairing again (same hardware, from afar) and swapping the device (other hardware, on site).
import 'reflect-metadata';
import { createPublicKey, randomUUID, verify as verifySig } from 'node:crypto';
import * as x509 from '@peculiar/x509';
import type { Pool, PoolClient } from 'pg';
import { shortenIp, writeAudit } from './audit.ts';
import type { Handelnd } from './auth/einladungen.ts';
import { checkCsr, fingerprint, signDeviceCsr, type Ca } from './ca/ca.ts';
import { codeHash, isValidCode, KopplungsFehler, normaliseCode } from './kopplung.ts';

/** The agent renews from this many days before expiry (spec 6.1). */
export const ERNEUERN_AB_TAGE = 30;
/** Not renewed this many days before expiry: „Braucht Aufmerksamkeit“. */
export const WARNUNG_TAGE = 14;
/** A renewal request is valid this long (clock difference and replay). */
export const ANFRAGE_MS = 5 * 60_000;
/** Fresh login for pairing again and swapping (spec 6.1). */
export const FRISCH_MS = 15 * 60_000;
const DAY_MS = 86_400_000;
const CLIENT_AUTH = '1.3.6.1.5.5.7.3.2';

export class ErneuerungsFehler extends Error {
  readonly status: 400 | 403 | 409;
  constructor(status: 400 | 403 | 409, message: string) {
    super(message);
    this.status = status;
  }
}

/** What the agent signs with its current key: purpose, time and the new request. */
export function erneuerungsText(zeit: string, csr: string): string {
  return `infobildschirme-erneuerung\n${zeit}\n${csr}`;
}

/**
 * Renewal by the agent (no login): it proves with a signature of its current key that it
 * holds the certificate. Only the current, still valid certificate of an active player with
 * the stored device ID counts – no grace period.
 */
export async function zertifikatErneuern(
  pool: Pool,
  ca: Ca,
  zwischenPem: string,
  e: {
    zertifikat: string;
    csr: string;
    geraetekennung: string;
    zeit: string;
    signatur: string;
    ip: string | null;
  },
  jetzt = new Date(),
): Promise<{ zertifikat: string; gueltigBis: Date }> {
  let cert: x509.X509Certificate;
  try {
    cert = new x509.X509Certificate(e.zertifikat);
  } catch {
    throw new ErneuerungsFehler(400, 'Zertifikat nicht lesbar.');
  }
  const eku = cert.getExtension(x509.ExtendedKeyUsageExtension);
  const vonUns =
    eku?.usages.includes(CLIENT_AUTH) === true &&
    (await cert.verify({ publicKey: ca.cert.publicKey, signatureOnly: true }).catch(() => false));
  if (!vonUns) throw new ErneuerungsFehler(403, 'Zertifikat nicht von dieser CA.');

  const zeit = Date.parse(e.zeit);
  if (!Number.isFinite(zeit) || Math.abs(jetzt.getTime() - zeit) > ANFRAGE_MS) {
    throw new ErneuerungsFehler(400, 'Zeit der Anfrage ungültig. Stimmt die Uhr des Players?');
  }
  const altKey = createPublicKey({
    key: Buffer.from(cert.publicKey.rawData),
    format: 'der',
    type: 'spki',
  });
  const echt = verifySig(
    'sha256',
    Buffer.from(erneuerungsText(e.zeit, e.csr)),
    { key: altKey, dsaEncoding: 'der' },
    Buffer.from(e.signatur, 'base64'),
  );
  if (!echt) throw new ErneuerungsFehler(403, 'Signatur stimmt nicht.');

  let csr: x509.Pkcs10CertificateRequest;
  try {
    csr = await checkCsr(e.csr);
  } catch (err) {
    throw new ErneuerungsFehler(400, err instanceof Error ? err.message : 'CSR ungültig.');
  }
  if (Buffer.from(csr.publicKey.rawData).equals(Buffer.from(cert.publicKey.rawData))) {
    throw new ErneuerungsFehler(400, 'Die Erneuerung braucht einen neuen Schlüssel.');
  }

  const alt = fingerprint(cert.rawData);
  const p = await pool.query<{ player_id: string; geraetekennung: string }>(
    'SELECT player_id, geraetekennung FROM zertifikat_erneuerung_player($1)',
    [alt],
  );
  const player = p.rows[0];
  if (!player || player.geraetekennung !== e.geraetekennung.toLowerCase()) {
    throw new ErneuerungsFehler(
      403,
      'Zertifikat abgelaufen, gesperrt, ersetzt oder unbekannt – das Gerät muss neu gekoppelt werden.',
    );
  }
  const neu = await signDeviceCsr(ca, e.csr, player.player_id);
  const r = await pool.query<{ ok: boolean }>(
    'SELECT zertifikat_erneuern($1, $2, $3, $4, $5, $6) AS ok',
    [player.player_id, alt, neu.seriennummer, neu.fingerabdruck, neu.gueltigBis, shortenIp(e.ip)],
  );
  if (!r.rows[0]?.ok) throw new ErneuerungsFehler(409, 'Das Zertifikat wurde gerade geändert.');
  return { zertifikat: neu.certPem + zwischenPem, gueltigBis: neu.gueltigBis };
}

/** State of the device certificate for the detail page and the overview. */
export function zertifikatStand(
  gueltigBis: Date | null,
  jetzt = new Date(),
): 'ok' | 'erneuerung' | 'knapp' | 'abgelaufen' | null {
  if (!gueltigBis) return null;
  const rest = gueltigBis.getTime() - jetzt.getTime();
  if (rest <= 0) return 'abgelaufen';
  if (rest <= WARNUNG_TAGE * DAY_MS) return 'knapp';
  if (rest <= ERNEUERN_AB_TAGE * DAY_MS) return 'erneuerung';
  return 'ok';
}

export interface WartendesGeraet {
  id: string;
  geraetekennung: string;
  netz: string | null;
  erstellt_am: Date;
  laeuft_ab: Date;
}

/** A device waiting to pair again: same device ID as the screen's active player. */
export async function wartetAufNeuKoppeln(
  c: PoolClient,
  bildschirmId: string,
): Promise<WartendesGeraet | null> {
  const r = await c.query<WartendesGeraet>(
    `SELECT k.id, k.geraetekennung, k.netz, k.erstellt_am, k.laeuft_ab
       FROM kopplungen k
       JOIN player p ON p.geraetekennung = k.geraetekennung
      WHERE p.bildschirm_id = $1 AND p.gesperrt_am IS NULL AND p.ersetzt_am IS NULL
        AND k.status = 'wartend' AND k.laeuft_ab > now()
      ORDER BY k.erstellt_am DESC LIMIT 1`,
    [bildschirmId],
  );
  return r.rows[0] ?? null;
}

interface Bildschirm {
  id: string;
  bereich_id: string;
  name: string;
}

/** Issues a certificate for a waiting pairing and makes it the screen's active player. */
async function uebernehmen(
  c: PoolClient,
  b: Bildschirm,
  kopplung: { id: string; csr: string; geraetekennung: string },
  art: 'erneut' | 'tausch',
  ca: Ca,
  zwischenPem: string,
  von: Handelnd,
): Promise<{ alt: { id: string; geraetekennung: string } | null; seriennummer: string }> {
  const alt = await c.query<{
    id: string;
    geraetekennung: string;
    zertifikat_fingerabdruck: Buffer;
    zertifikat_seriennummer: string;
    alt_fingerabdruck: Buffer | null;
  }>(
    `UPDATE player SET ersetzt_am = now()
      WHERE bildschirm_id = $1 AND gesperrt_am IS NULL AND ersetzt_am IS NULL
      RETURNING id, geraetekennung, zertifikat_fingerabdruck, zertifikat_seriennummer, alt_fingerabdruck`,
    [b.id],
  );
  const vorher = alt.rows[0] ?? null;
  if (vorher) {
    const grund = art === 'erneut' ? 'ersetzt' : 'getauscht';
    for (const f of [vorher.zertifikat_fingerabdruck, vorher.alt_fingerabdruck]) {
      if (!f) continue;
      await c.query(
        `INSERT INTO zertifikat_sperren (fingerabdruck, seriennummer, player_id, grund)
         VALUES ($1, $2, $3, $4) ON CONFLICT DO NOTHING`,
        [f, vorher.zertifikat_seriennummer, vorher.id, grund],
      );
    }
  }
  const playerId = randomUUID();
  const cert = await signDeviceCsr(ca, kopplung.csr, playerId);
  await c.query(
    `INSERT INTO player (id, bildschirm_id, geraetekennung, zertifikat_seriennummer,
                         zertifikat_fingerabdruck, zertifikat_gueltig_bis)
     VALUES ($1, $2, $3, $4, $5, $6)`,
    [
      playerId,
      b.id,
      kopplung.geraetekennung,
      cert.seriennummer,
      cert.fingerabdruck,
      cert.gueltigBis,
    ],
  );
  await c.query(
    `UPDATE kopplungen SET status = 'bestaetigt', art = $2, bildschirm_id = $3, player_id = $4,
            zertifikat = $5, bestaetigt_am = now(), bestaetigt_von = $6
      WHERE id = $1`,
    [kopplung.id, art, b.id, playerId, cert.certPem + zwischenPem, von.id],
  );
  return {
    alt: vorher ? { id: vorher.id, geraetekennung: vorher.geraetekennung } : null,
    seriennummer: cert.seriennummer,
  };
}

async function bildschirm(c: PoolClient, id: string): Promise<Bildschirm> {
  const r = await c.query<Bildschirm>(
    'SELECT id, bereich_id, name FROM bildschirme WHERE id = $1 AND ausgemustert_am IS NULL',
    [id],
  );
  const b = r.rows[0];
  if (!b) throw new KopplungsFehler('nicht_gefunden', 'Diesen Bildschirm gibt es nicht.');
  return b;
}

/** Pairing again: the screen's own device (same ID) asks from afar; the IT confirms. */
export async function neuKoppeln(
  c: PoolClient,
  bildschirmId: string,
  kopplungId: string,
  ca: Ca,
  zwischenPem: string,
  von: Handelnd,
  ip: string | null,
): Promise<void> {
  const b = await bildschirm(c, bildschirmId);
  const k = await c.query<{ id: string; csr: string; geraetekennung: string }>(
    `SELECT k.id, k.csr, k.geraetekennung FROM kopplungen k
       JOIN player p ON p.geraetekennung = k.geraetekennung
      WHERE k.id = $1 AND k.status = 'wartend' AND k.laeuft_ab > now()
        AND p.bildschirm_id = $2 AND p.gesperrt_am IS NULL AND p.ersetzt_am IS NULL
        FOR UPDATE OF k`,
    [kopplungId, bildschirmId],
  );
  const kopplung = k.rows[0];
  if (!kopplung) {
    throw new KopplungsFehler(
      'nicht_gefunden',
      'Das Gerät wartet nicht mehr. Es fragt nach einigen Minuten von selbst erneut an.',
    );
  }
  const r = await uebernehmen(c, b, kopplung, 'erneut', ca, zwischenPem, von);
  await writeAudit(c, {
    benutzer: von,
    bereichId: b.bereich_id,
    modul: 'bildschirme',
    aktion: 'neu_gekoppelt',
    objekt: b.id,
    ergebnis: 'ok',
    details: {
      bildschirm: b.name,
      geraetekennung: kopplung.geraetekennung.slice(0, 12),
      zertifikat_seriennummer: r.seriennummer,
      hinweis: 'gleiche Hardware',
    },
    ip,
  });
}

/** Swapping the device: the code from the new device's display; its ID must differ. */
export async function geraetTauschen(
  c: PoolClient,
  bildschirmId: string,
  code: string,
  key: Buffer,
  ca: Ca,
  zwischenPem: string,
  von: Handelnd,
  ip: string | null,
): Promise<void> {
  const b = await bildschirm(c, bildschirmId);
  const n = normaliseCode(code);
  if (!isValidCode(n)) {
    throw new KopplungsFehler('code_ungueltig', 'Der Code muss aus 6 erlaubten Zeichen bestehen.');
  }
  const k = await c.query<{ id: string; csr: string; geraetekennung: string }>(
    `SELECT id, csr, geraetekennung FROM kopplungen
      WHERE code_hash = $1 AND status = 'wartend' AND laeuft_ab > now() FOR UPDATE`,
    [codeHash(n, key)],
  );
  const kopplung = k.rows[0];
  if (!kopplung) {
    throw new KopplungsFehler(
      'nicht_gefunden',
      'Zu diesem Code wartet kein Gerät. Prüfe den Code auf dem Display; er gilt 15 Minuten.',
    );
  }
  const gleich = await c.query(
    `SELECT 1 FROM player WHERE bildschirm_id = $1 AND geraetekennung = $2
        AND gesperrt_am IS NULL AND ersetzt_am IS NULL`,
    [b.id, kopplung.geraetekennung],
  );
  if (gleich.rowCount) {
    throw new KopplungsFehler(
      'code_ungueltig',
      'Das ist das bisherige Gerät dieses Bildschirms. Nimm „Neu koppeln“ statt „Gerät tauschen“.',
    );
  }
  const aktivWoanders = await c.query(
    `SELECT 1 FROM player WHERE geraetekennung = $1 AND bildschirm_id <> $2
        AND gesperrt_am IS NULL AND ersetzt_am IS NULL`,
    [kopplung.geraetekennung, b.id],
  );
  if (aktivWoanders.rowCount) {
    throw new KopplungsFehler(
      'code_ungueltig',
      'Dieses Gerät gehört zu einem anderen Bildschirm. Mustere den anderen Bildschirm vorher aus.',
    );
  }
  const r = await uebernehmen(c, b, kopplung, 'tausch', ca, zwischenPem, von);
  await writeAudit(c, {
    benutzer: von,
    bereichId: b.bereich_id,
    modul: 'bildschirme',
    aktion: 'geraet_getauscht',
    objekt: b.id,
    ergebnis: 'ok',
    details: {
      bildschirm: b.name,
      alte_kennung: r.alt?.geraetekennung.slice(0, 12) ?? null,
      neue_kennung: kopplung.geraetekennung.slice(0, 12),
      zertifikat_seriennummer: r.seriennummer,
    },
    ip,
  });
}

/** Fresh login for pairing again and swapping: session younger than 15 minutes. */
export function frisch(erstelltAm: Date, jetzt = new Date()): boolean {
  return jetzt.getTime() - erstelltAm.getTime() <= FRISCH_MS;
}

export interface AufmerksamkeitZeile {
  id: string;
  nummer: number;
  name: string;
  grund: 'kopplung' | 'abgelaufen' | 'knapp';
  gueltig_bis: Date | null;
}

/**
 * Screens for „Braucht Aufmerksamkeit“ (spec 6.1): a device waits to pair again, the
 * certificate expired, or it expires within 14 days without renewal.
 */
export async function geraeteMitHinweis(c: PoolClient): Promise<AufmerksamkeitZeile[]> {
  const r = await c.query<AufmerksamkeitZeile>(
    `SELECT b.id, b.nummer, b.name, p.zertifikat_gueltig_bis AS gueltig_bis,
            CASE WHEN EXISTS (SELECT 1 FROM kopplungen k
                               WHERE k.geraetekennung = p.geraetekennung
                                 AND k.status = 'wartend' AND k.laeuft_ab > now()) THEN 'kopplung'
                 WHEN p.zertifikat_gueltig_bis <= now() THEN 'abgelaufen'
                 ELSE 'knapp' END AS grund
       FROM bildschirme b
       JOIN player p ON p.bildschirm_id = b.id AND p.gesperrt_am IS NULL AND p.ersetzt_am IS NULL
      WHERE b.ausgemustert_am IS NULL
        AND (p.zertifikat_gueltig_bis <= now() + make_interval(days => $1)
             OR EXISTS (SELECT 1 FROM kopplungen k
                         WHERE k.geraetekennung = p.geraetekennung
                           AND k.status = 'wartend' AND k.laeuft_ab > now()))
      ORDER BY p.zertifikat_gueltig_bis, b.nummer`,
    [WARNUNG_TAGE],
  );
  return r.rows;
}
