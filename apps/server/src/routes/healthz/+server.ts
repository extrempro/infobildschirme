import { json } from '@sveltejs/kit';
import { getPool } from '#lib/server/db/pool.ts';
import { checkHealth } from '#lib/server/health.ts';
import type { RequestHandler } from './$types';

export const GET: RequestHandler = async () => {
  const result = await checkHealth(async () => {
    await getPool().query('SELECT 1');
  });
  return json(result.body, {
    status: result.ok ? 200 : 503,
    headers: { 'cache-control': 'no-store' },
  });
};
