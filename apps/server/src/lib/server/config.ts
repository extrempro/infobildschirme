import { readFileSync } from 'node:fs';

/**
 * Reads a setting from the environment. If `<NAME>_FILE` is set, the value is read from
 * that file instead (Docker secrets). Surrounding whitespace is removed.
 */
export function readSetting(
  name: string,
  env: NodeJS.ProcessEnv = process.env,
  readFile: (path: string) => string = (p) => readFileSync(p, 'utf8'),
): string | undefined {
  const file = env[`${name}_FILE`];
  if (file) {
    const content = readFile(file).trim();
    return content === '' ? undefined : content;
  }
  const value = env[name];
  return value === undefined || value === '' ? undefined : value;
}

export function requireSetting(name: string, env: NodeJS.ProcessEnv = process.env): string {
  const value = readSetting(name, env);
  if (value === undefined) throw new Error(`Einstellung ${name} fehlt`);
  return value;
}

/**
 * Builds a connection string from a URL without password plus a separate password
 * (e.g. from a Docker secret). A password already contained in the URL is kept.
 */
export function connectionString(url: string, password?: string): string {
  const parsed = new URL(url);
  if (!['postgres:', 'postgresql:'].includes(parsed.protocol)) {
    throw new Error('Datenbank-URL muss mit postgres:// beginnen');
  }
  if (password && !parsed.password) parsed.password = password;
  return parsed.toString();
}

export function databaseUrl(
  prefix: 'DATABASE' | 'MIGRATION_DATABASE' | 'GATEWAY_DATABASE' | 'JOBS_DATABASE',
  env = process.env,
): string {
  return connectionString(
    requireSetting(`${prefix}_URL`, env),
    readSetting(`${prefix}_PASSWORD`, env),
  );
}
