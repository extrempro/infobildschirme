// Entry point of the worker container. Applies the database migrations and installs the
// pg-boss schema (as owner), then runs the background jobs with the jobs role (spec 15.3).
import { databaseUrl, readSetting, requireSetting } from './lib/server/config.ts';
import { migrate } from './lib/server/db/migrate.ts';
import { bossEinrichten, dienstStarten } from './lib/server/jobs/dienst.ts';
import { medienPfad } from './lib/server/medien/ablage.ts';
import {
  serverZertifikateErneuern,
  signiererLaden,
  standMelden,
} from './lib/server/ca/erneuerung.ts';
import type { Signierer } from './lib/server/manifest/signatur.ts';
import { adressePruefen } from './lib/server/spielplan/holen.ts';
import type { SicherungsKonfig } from './lib/server/sicherung/lauf.ts';
import type { S3Ziel } from './lib/server/sicherung/s3.ts';
import pg from 'pg';

const onlyMigrate = process.argv.includes('--nur-migrieren');

/** Only for the E2E tests: the invented API runs on the same machine. */
const spielplanLoopback = readSetting('SPIELPLAN_ERLAUBE_LOOPBACK') === '1';

/**
 * SPIELPLAN_URL (spec 8.1): start value as long as the IT has not entered an address in the
 * admin UI. Checked like an entry there.
 */
function spielplanAdresse(): string | null {
  const url = readSetting('SPIELPLAN_URL');
  if (!url) return null;
  const p = adressePruefen(url, spielplanLoopback);
  if (!p.ok) throw new Error(`SPIELPLAN_URL: ${p.fehler}`);
  return p.url;
}

function sicherungKonfig(
  ownerUrl: string,
  medien: string | null,
): { pool: pg.Pool; konfig: SicherungsKonfig } | null {
  const pfad = readSetting('SICHERUNG_PFAD');
  const schluessel = readSetting('BACKUP_KEY');
  if (!pfad || !schluessel) return null;
  const endpoint = readSetting('BACKUP_S3_ENDPOINT');
  const s3: S3Ziel | null = endpoint
    ? {
        endpoint: new URL(endpoint),
        bucket: requireSetting('BACKUP_S3_BUCKET'),
        region: readSetting('BACKUP_S3_REGION') ?? 'us-east-1',
        zugriff: requireSetting('BACKUP_S3_ACCESS_KEY'),
        geheim: requireSetting('BACKUP_S3_SECRET_KEY'),
        praefix: readSetting('BACKUP_S3_PRAEFIX') ?? '',
        virtuell: readSetting('BACKUP_S3_ADRESSIERUNG') === 'virtuell',
      }
    : null;
  if (s3 && s3.endpoint.protocol !== 'https:') {
    throw new Error('BACKUP_S3_ENDPOINT muss https verwenden');
  }
  const pool = new pg.Pool({
    connectionString: ownerUrl,
    max: 2,
    application_name: 'infobildschirme-sicherung',
  });
  pool.on('error', (err) => console.error(`Sicherung: Datenbankverbindung: ${err.message}`));
  return {
    pool,
    konfig: {
      pfad,
      medien,
      datenbankUrl: ownerUrl,
      schluessel,
      s3,
      revision: readSetting('REVISION') ?? null,
    },
  };
}

async function main(): Promise<void> {
  const ownerUrl = databaseUrl('MIGRATION_DATABASE');
  const applied = await migrate(ownerUrl);
  console.log(
    applied.length > 0 ? `Migrationen angewendet: ${applied.join(', ')}` : 'Datenbank ist aktuell',
  );
  await bossEinrichten(ownerUrl);
  if (onlyMigrate) return;

  if (!readSetting('JOBS_DATABASE_URL')) {
    throw new Error('JOBS_DATABASE_URL fehlt (Anmelde-Rolle des Workers, siehe deploy/README.md)');
  }
  const medienRoot = medienPfad();
  if (!medienRoot) console.warn('MEDIEN_PFAD fehlt – Medien werden nicht umgerechnet');

  // Server certificates (spec 3.2): issued and renewed here with the intermediate CA.
  const pfad = readSetting('ZERTIFIKATE_PFAD');
  const zwischenKey = readSetting('CA_INTERMEDIATE_KEY');
  let signierer: Signierer | null = null;
  let zertifikatePruefen: Parameters<typeof dienstStarten>[0]['zertifikatePruefen'];
  if (pfad && zwischenKey) {
    const zwischen = { keyPem: zwischenKey, certPem: requireSetting('CA_INTERMEDIATE_CERT') };
    const gatewayUrl = requireSetting('GATEWAY_URL');
    signierer = await signiererLaden(pfad, zwischen.certPem).catch(() => null);
    zertifikatePruefen = async (pool) => {
      const stand = await serverZertifikateErneuern({ pfad, zwischen, gatewayUrl });
      for (const s of stand) {
        if (s.erneuert) console.log(`Zertifikat ${s.art} neu ausgestellt (${s.grund})`);
        if (s.fehler) console.error(`Zertifikat ${s.art} nicht erneuert: ${s.fehler}`);
      }
      await standMelden(pool, stand, zwischen.certPem);
      const neu = stand.some((s) => s.art === 'manifest' && s.erneuert);
      if (!neu && signierer) return undefined;
      signierer = await signiererLaden(pfad, zwischen.certPem);
      return signierer;
    };
  } else {
    console.warn('Zwischen-CA oder ZERTIFIKATE_PFAD fehlt – keine Zertifikate, keine Manifeste');
  }

  // Backup (spec 12.2): with the owner connection (pg_dump reads past RLS).
  const sicherung = sicherungKonfig(ownerUrl, medienRoot);
  if (!sicherung) console.warn('SICHERUNG_PFAD oder BACKUP_KEY fehlt – keine Datensicherung');
  else if (!sicherung.konfig.s3) console.warn('Keine Kopie außer Haus eingerichtet (BACKUP_S3_*)');
  // For the admin page: whether the worker backs up and copies off-site.
  const stand = new pg.Pool({ connectionString: ownerUrl, max: 1 });
  await stand
    .query(
      `INSERT INTO einstellungen (schluessel, wert) VALUES ('sicherung.worker', $1)
       ON CONFLICT (schluessel) DO UPDATE SET wert = EXCLUDED.wert, geaendert_am = now()`,
      [JSON.stringify({ eingerichtet: !!sicherung, ausser_haus: !!sicherung?.konfig.s3 })],
    )
    .finally(() => stand.end());

  const dienst = await dienstStarten({
    sicherung,
    jobsUrl: databaseUrl('JOBS_DATABASE'),
    medienRoot,
    signierer,
    zertifikatePruefen,
    spielplanUrl: spielplanAdresse(),
    spielplanLoopback,
    // own directory: the worker's /run/secrets also holds database passwords and the CA key
    geheimnisse: readSetting('DATENQUELLEN_SECRETS') ?? '/run/datenquellen',
  });
  console.log('Worker bereit');

  let stopping = false;
  const stop = async () => {
    if (stopping) return;
    stopping = true;
    await dienst.stop().catch(() => undefined);
    console.log('Worker beendet');
    process.exit(0);
  };
  process.on('SIGTERM', () => void stop());
  process.on('SIGINT', () => void stop());
}

main().catch((err: unknown) => {
  console.error('Worker konnte nicht starten:', err instanceof Error ? err.message : err);
  process.exit(1);
});
