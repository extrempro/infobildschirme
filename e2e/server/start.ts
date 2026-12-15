// Starts everything the E2E tests need: a fresh test database (migrated, app role, SSO group
// mapping), the OIDC mock and the built server. Used as Playwright webServer command.
import { spawn } from 'node:child_process';
import { randomBytes } from 'node:crypto';
import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import pg from 'pg';
import { createIntermediate, createRoot } from '../../apps/server/src/lib/server/ca/ca.ts';
import { migrate } from '../../apps/server/src/lib/server/db/migrate.ts';
import { startOidcMock } from './oidc-mock.ts';
import { startSpielplanApi } from './spielplan-api.ts';
import { startZabbixApi, ZABBIX_TOKEN } from './zabbix-api.ts';

const port = Number(process.env.E2E_PORT ?? 4173);
const idpPort = Number(process.env.E2E_IDP_PORT ?? 4174);
const gatewayPort = Number(process.env.E2E_GATEWAY_PORT ?? 4175);
const apiPort = Number(process.env.E2E_API_PORT ?? 4176);
const zabbixPort = Number(process.env.E2E_ZABBIX_PORT ?? 4177);
const adminUrl = process.env.TEST_DATABASE_ADMIN_URL;
if (!adminUrl) throw new Error('TEST_DATABASE_ADMIN_URL fehlt (siehe .env.example)');

const dbName = `signage_e2e_${randomBytes(4).toString('hex')}`;
const appPassword = randomBytes(18).toString('base64url');
const jobsPassword = randomBytes(18).toString('base64url');

function urlFor(db: string, user?: string, password?: string) {
  const u = new URL(adminUrl!);
  u.pathname = `/${db}`;
  if (user) {
    u.username = user;
    u.password = password ?? '';
  }
  return u.toString();
}

const admin = new pg.Client({ connectionString: adminUrl });
await admin.connect();
await admin.query(`CREATE DATABASE ${admin.escapeIdentifier(dbName)}`);
await admin.end();

const ownerUrl = urlFor(dbName);
await migrate(ownerUrl);
const owner = new pg.Client({ connectionString: ownerUrl });
await owner.connect();
const exists = await owner.query("SELECT 1 FROM pg_roles WHERE rolname = 'signage_e2e_app'");
await owner.query(
  `${exists.rowCount ? 'ALTER' : 'CREATE'} ROLE signage_e2e_app LOGIN PASSWORD ${owner.escapeLiteral(appPassword)}`,
);
await owner.query('GRANT signage_rw TO signage_e2e_app');
await owner.query(`GRANT CONNECT ON DATABASE ${owner.escapeIdentifier(dbName)} TO signage_e2e_app`);
// Login role of the worker (jobs role, spec 15.3)
const jobsExists = await owner.query("SELECT 1 FROM pg_roles WHERE rolname = 'signage_e2e_jobs'");
await owner.query(
  `${jobsExists.rowCount ? 'ALTER' : 'CREATE'} ROLE signage_e2e_jobs LOGIN PASSWORD ${owner.escapeLiteral(jobsPassword)}`,
);
await owner.query('GRANT signage_jobs TO signage_e2e_jobs');
// Login role of the gateway (only the functions gateway_*)
const gwExists = await owner.query("SELECT 1 FROM pg_roles WHERE rolname = 'signage_e2e_gw'");
await owner.query(
  `${gwExists.rowCount ? 'ALTER' : 'CREATE'} ROLE signage_e2e_gw LOGIN PASSWORD ${owner.escapeLiteral(jobsPassword)}`,
);
await owner.query('GRANT signage_gateway TO signage_e2e_gw');
await owner.query(`GRANT CONNECT ON DATABASE ${owner.escapeIdentifier(dbName)} TO signage_e2e_gw`);
await owner.query(
  `GRANT CONNECT ON DATABASE ${owner.escapeIdentifier(dbName)} TO signage_e2e_jobs`,
);
await owner.query(
  `INSERT INTO sso_gruppen (gruppe, rolle, bereich_id)
   SELECT 'grp-redaktion-oeffentlich', 'redaktion', id FROM bereiche WHERE kuerzel = 'oeffentlich'`,
);
await owner.end();

// Own CA for pairing (test only, new each run).
const wurzel = await createRoot('Test Wurzel-CA');
// Short-lived on purpose (about 110 days): the overview then shows the warning for the
// intermediate CA (spec 3.2), while gateway and manifest certificates stay fine.
const zwischen = await createIntermediate(wurzel, 'Test Zwischen-CA', 0.3);
const medien = await mkdtemp(join(tmpdir(), 'signage-e2e-medien-'));
// Gateway and manifest certificates: the worker issues them here (spec 3.2).
const zertifikate = await mkdtemp(join(tmpdir(), 'signage-e2e-zertifikate-'));
const gatewayUrl = `wss://localhost:${gatewayPort}/v1/verbinden`;
// Build from the admin UI (0.84.0): tests/bau.spec.ts plays the build service with this
// token and writes its files to this folder (same names in the test).
const bauAusgabe = fileURLToPath(new URL('../.bau-ausgabe/', import.meta.url));
await rm(bauAusgabe, { recursive: true, force: true });
await mkdir(bauAusgabe, { recursive: true });

const clientId = 'infobildschirme-e2e';
const clientSecret = randomBytes(16).toString('hex');
const idp = await startOidcMock({ port: idpPort, clientId, clientSecret });

// Invented Spielplan-API (spec 8.1) for the data source page.
const api = await startSpielplanApi(apiPort);
// Invented Zabbix (0.112.0): its token as „Docker secret“ in an own directory.
const zabbix = await startZabbixApi(zabbixPort);
const datenquellenSecrets = join(tmpdir(), `e2e-datenquellen-${process.pid}`);
await mkdir(datenquellenSecrets, { recursive: true });
await writeFile(join(datenquellenSecrets, 'zabbix-token'), ZABBIX_TOKEN);

const serverDir = fileURLToPath(new URL('../../apps/server/', import.meta.url));
// Worker: converts uploads and builds manifests (runs from source, Node type stripping).
const worker = spawn(process.execPath, ['src/worker.ts'], {
  cwd: serverDir,
  stdio: 'inherit',
  env: {
    ...process.env,
    MIGRATION_DATABASE_URL: ownerUrl,
    JOBS_DATABASE_URL: urlFor(dbName, 'signage_e2e_jobs', jobsPassword),
    MEDIEN_PFAD: medien,
    BAU_AUSGABE: bauAusgabe,
    ZERTIFIKATE_PFAD: zertifikate,
    CA_INTERMEDIATE_CERT: zwischen.certPem,
    CA_INTERMEDIATE_KEY: zwischen.keyPem,
    GATEWAY_URL: gatewayUrl,
    SPIELPLAN_URL: `http://127.0.0.1:${apiPort}/spielplan`,
    // Only here: the invented API runs on the same machine.
    SPIELPLAN_ERLAUBE_LOOPBACK: '1',
    DATENQUELLEN_SECRETS: datenquellenSecrets,
  },
});
// Player gateway (mTLS) for the test with the real agent (tests/zusammenspiel.spec.ts).
const gateway = spawn(process.execPath, ['src/gateway.ts'], {
  cwd: serverDir,
  stdio: 'inherit',
  env: {
    ...process.env,
    GATEWAY_DATABASE_URL: urlFor(dbName, 'signage_e2e_gw', jobsPassword),
    GATEWAY_PORT: String(gatewayPort),
    GATEWAY_HOST_BIND: '127.0.0.1',
    ZERTIFIKATE_PFAD: zertifikate,
    CA_ROOT_CERT: wurzel.certPem,
    CA_INTERMEDIATE_CERT: zwischen.certPem,
    MEDIEN_PFAD: medien,
  },
});
const child = spawn(process.execPath, ['build'], {
  cwd: serverDir,
  stdio: 'inherit',
  env: {
    ...process.env,
    PORT: String(port),
    HOST: '127.0.0.1',
    ORIGIN: `http://localhost:${port}`,
    PUBLIC_URL: `http://localhost:${port}`,
    DATABASE_URL: urlFor(dbName, 'signage_e2e_app', appPassword),
    MEDIEN_PFAD: medien,
    // Uploads stream to disk with their own limits (hooks keep other bodies small).
    BODY_SIZE_LIMIT: 'Infinity',
    SETTINGS_KEY: randomBytes(32).toString('base64'),
    OIDC_ISSUER: `http://localhost:${idpPort}`,
    OIDC_CLIENT_ID: clientId,
    OIDC_CLIENT_SECRET: clientSecret,
    OIDC_VERWALTUNG_GRUPPE: 'grp-it',
    OIDC_GRUPPENSUCHE: `http://localhost:${idpPort}/graph`,
    BAU_TOKEN: 'e2e-bau-token-nur-fuer-tests',
    BAU_AUSGABE: bauAusgabe,
    CA_ROOT_CERT: wurzel.certPem,
    CA_INTERMEDIATE_CERT: zwischen.certPem,
    CA_INTERMEDIATE_KEY: zwischen.keyPem,
    GATEWAY_URL: gatewayUrl,
    SPIELPLAN_ERLAUBE_LOOPBACK: '1',
    // All test logins come from one address; the per-address limit is tested in unit tests.
    RATE_LIMIT_ANMELDUNG_IP: '100000',
    RATE_LIMIT_KOPPLUNG_IP: '100000',
    // One IT account pairs in every project; the limiter itself is tested in unit tests.
    RATE_LIMIT_KOPPLUNGSCODE: '100000',
  },
});

let stopping = false;
async function stop() {
  if (stopping) return;
  stopping = true;
  if (child.exitCode === null) {
    const exited = new Promise((resolve) => child.once('exit', resolve));
    child.kill('SIGTERM');
    await Promise.race([exited, new Promise((resolve) => setTimeout(resolve, 5_000))]);
  }
  if (gateway.exitCode === null) gateway.kill('SIGTERM');
  if (worker.exitCode === null) {
    const beendet = new Promise((resolve) => worker.once('exit', resolve));
    worker.kill('SIGTERM');
    await Promise.race([beendet, new Promise((resolve) => setTimeout(resolve, 5_000))]);
  }
  idp.close();
  api.close();
  zabbix.close();
  await rm(medien, { recursive: true, force: true }).catch(() => undefined);
  await rm(zertifikate, { recursive: true, force: true }).catch(() => undefined);
  await rm(bauAusgabe, { recursive: true, force: true }).catch(() => undefined);
  const c = new pg.Client({ connectionString: adminUrl });
  await c.connect().catch(() => undefined);
  await c
    .query(`DROP DATABASE IF EXISTS ${c.escapeIdentifier(dbName)} WITH (FORCE)`)
    .catch(() => undefined);
  await c.end().catch(() => undefined);
  process.exit(0);
}
process.on('SIGTERM', stop);
process.on('SIGINT', stop);
worker.on('exit', (code) => {
  if (!stopping) {
    console.error(`Worker beendet (Code ${code})`);
    void stop();
  }
});
child.on('exit', (code) => {
  if (!stopping) {
    console.error(`Server beendet (Code ${code})`);
    void stop();
  }
});
