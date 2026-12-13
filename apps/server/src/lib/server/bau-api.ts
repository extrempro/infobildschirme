// Access of the build service (from 0.84.0): bearer token BAU_TOKEN, rate limited per IP.
// Without BAU_TOKEN the API does not exist (404).
import { error, type RequestEvent } from '@sveltejs/kit';
import type { PoolClient } from 'pg';
import { bauEinstellungen } from './bau.ts';
import { withContext } from './db/context.ts';
import { getPool } from './db/pool.ts';
import { tokenPasst } from './messwerte.ts';
import { bauLimit } from './ratelimit.ts';
import { clientIp } from './request.ts';

export function bauZugang(event: RequestEvent): { ausgabe: string } {
  const e = bauEinstellungen();
  if (!e.token || !e.ausgabe) error(404, 'Nicht gefunden.');
  if (!bauLimit.hit(`bau:${clientIp(event) ?? '?'}`)) error(429, 'Zu viele Anfragen.');
  if (!tokenPasst(event.request.headers.get('authorization'), e.token)) error(401, 'Token fehlt.');
  return { ausgabe: e.ausgabe };
}

/** The jobs are not bound to an area. */
export function bauDb<T>(fn: (c: PoolClient) => Promise<T>): Promise<T> {
  return withContext(getPool(), { bereiche: [], voll: false, standorte: [] }, fn);
}
