// Starts everything the E2E tests need: a fresh test database (migrated, app role, SSO group
// mapping), the OIDC mock and the built server. Used as Playwright webServer command.
import { spawn } from 'node:child_process';
import { randomBytes } from 'node:crypto';
import { fileURLToPath } from 'node:url';
import pg from 'pg';
import { createIntermediate, createRoot } from '../../apps/server/src/lib/server/ca/ca.ts';
import { migrate } from '../../apps/server/src/lib/server/db/migrate.ts';
import { startOidcMock } from './oidc-mock.ts';

const port = Number(process.env.E2E_PORT ?? 4173);
const idpPort = Number(process.env.E2E_IDP_PORT ?? 4174);
const adminUrl = process.env.TEST_DATABASE_ADMIN_URL;
if (!adminUrl) throw new Error('TEST_DATABASE_ADMIN_URL fehlt (siehe .env.example)');

const dbName = `signage_e2e_${randomBytes(4).toString('hex')}`;
const appPassword = randomBytes(18).toString('base64url');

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
await owner.query(
  `INSERT INTO sso_gruppen (gruppe, rolle, bereich_id)
   SELECT 'grp-redaktion-oeffentlich', 'redaktion', id FROM bereiche WHERE kuerzel = 'oeffentlich'`,
);
await owner.end();

// Own CA for pairing (test only, new each run).
const wurzel = await createRoot('Test Wurzel-CA');
const zwischen = await createIntermediate(wurzel, 'Test Zwischen-CA');

const clientId = 'infobildschirme-e2e';
const clientSecret = randomBytes(16).toString('hex');
const idp = await startOidcMock({ port: idpPort, clientId, clientSecret });

const serverDir = fileURLToPath(new URL('../../apps/server/', import.meta.url));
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
    SETTINGS_KEY: randomBytes(32).toString('base64'),
    OIDC_ISSUER: `http://localhost:${idpPort}`,
    OIDC_CLIENT_ID: clientId,
    OIDC_CLIENT_SECRET: clientSecret,
    OIDC_VERWALTUNG_GRUPPE: 'grp-it',
    CA_ROOT_CERT: wurzel.certPem,
    CA_INTERMEDIATE_CERT: zwischen.certPem,
    CA_INTERMEDIATE_KEY: zwischen.keyPem,
    GATEWAY_URL: 'wss://localhost:4175/v1/verbinden',
    // All test logins come from one address; the per-address limit is tested in unit tests.
    RATE_LIMIT_ANMELDUNG_IP: '100000',
    RATE_LIMIT_KOPPLUNG_IP: '100000',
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
  idp.close();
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
child.on('exit', (code) => {
  if (!stopping) {
    console.error(`Server beendet (Code ${code})`);
    void stop();
  }
});
