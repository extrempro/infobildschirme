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

  const dienst = await dienstStarten({
    jobsUrl: databaseUrl('JOBS_DATABASE'),
    medienRoot,
    signierer,
    zertifikatePruefen,
    spielplanUrl: spielplanAdresse(),
    spielplanLoopback,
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
