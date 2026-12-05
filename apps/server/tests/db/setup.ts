// Creates a fresh, migrated test database per test file and login roles for the app.
// Needs TEST_DATABASE_ADMIN_URL (a role that may create databases and roles), e.g.
// postgres://postgres:postgres@localhost:5432/postgres
import { randomBytes } from 'node:crypto';
import pg from 'pg';
import { migrate } from '../../src/lib/server/db/migrate.ts';

export interface TestDb {
  ownerUrl: string;
  appPool: pg.Pool;
  jobsPool: pg.Pool;
  /** Connection data of the jobs role (worker). */
  jobsUrl: string;
  /** Pool and connection data of the gateway role (only gateway_* functions). */
  gatewayPool: pg.Pool;
  gatewayUrl: string;
  owner: pg.Pool;
  drop: () => Promise<void>;
}

function adminUrl(): string {
  const url = process.env.TEST_DATABASE_ADMIN_URL;
  if (!url) {
    throw new Error(
      'TEST_DATABASE_ADMIN_URL fehlt. Beispiel: postgres://postgres:postgres@localhost:5432/postgres',
    );
  }
  return url;
}

function withDatabase(url: string, db: string, user?: string, password?: string): string {
  const u = new URL(url);
  u.pathname = `/${db}`;
  if (user) {
    u.username = user;
    u.password = password ?? '';
  }
  return u.toString();
}

async function ensureLoginRole(admin: pg.Client, name: string, password: string, member: string) {
  const exists = await admin.query('SELECT 1 FROM pg_roles WHERE rolname = $1', [name]);
  const ident = admin.escapeIdentifier(name);
  const pw = admin.escapeLiteral(password);
  if (exists.rowCount === 0) {
    await admin.query(`CREATE ROLE ${ident} LOGIN PASSWORD ${pw}`);
  } else {
    await admin.query(`ALTER ROLE ${ident} LOGIN PASSWORD ${pw}`);
  }
  await admin.query(`GRANT ${admin.escapeIdentifier(member)} TO ${ident}`);
}

export async function createTestDb(): Promise<TestDb> {
  const base = adminUrl();
  const name = `signage_test_${randomBytes(6).toString('hex')}`;
  const admin = new pg.Client({ connectionString: base });
  await admin.connect();
  try {
    await admin.query(`CREATE DATABASE ${admin.escapeIdentifier(name)}`);
  } finally {
    await admin.end();
  }

  const ownerUrl = withDatabase(base, name);
  await migrate(ownerUrl);

  const password = randomBytes(18).toString('base64url');
  const roles = new pg.Client({ connectionString: ownerUrl });
  await roles.connect();
  try {
    await ensureLoginRole(roles, 'signage_test_app', password, 'signage_rw');
    await ensureLoginRole(roles, 'signage_test_jobs', password, 'signage_jobs');
    await ensureLoginRole(roles, 'signage_test_gw', password, 'signage_gateway');
    await roles.query(
      `GRANT CONNECT ON DATABASE ${roles.escapeIdentifier(name)} TO signage_test_app, signage_test_jobs, signage_test_gw`,
    );
  } finally {
    await roles.end();
  }

  const appPool = new pg.Pool({
    connectionString: withDatabase(base, name, 'signage_test_app', password),
    max: 2,
  });
  const jobsUrl = withDatabase(base, name, 'signage_test_jobs', password);
  const jobsPool = new pg.Pool({
    connectionString: jobsUrl,
    max: 1,
  });
  const owner = new pg.Pool({ connectionString: ownerUrl, max: 2 });
  const gatewayUrl = withDatabase(base, name, 'signage_test_gw', password);
  const gatewayPool = new pg.Pool({ connectionString: gatewayUrl, max: 3 });

  // Dropping the database (WITH FORCE) can end a connection that is still closing; such
  // an error at teardown must not fail the run. Queries of tests still reject normally.
  for (const pool of [appPool, jobsPool, gatewayPool, owner]) {
    pool.on('error', () => undefined);
    pool.on('connect', (client) => client.on('error', () => undefined));
  }

  return {
    ownerUrl,
    appPool,
    jobsPool,
    jobsUrl,
    gatewayPool,
    gatewayUrl,
    owner,
    drop: async () => {
      await Promise.all([appPool.end(), jobsPool.end(), gatewayPool.end(), owner.end()]);
      const c = new pg.Client({ connectionString: base });
      await c.connect();
      try {
        await c.query(`DROP DATABASE IF EXISTS ${c.escapeIdentifier(name)} WITH (FORCE)`);
      } finally {
        await c.end();
      }
    },
  };
}
