import type { Pool, PoolClient } from 'pg';

/** Access context of one request; decides what Row Level Security lets through. */
export interface DbContext {
  /** IDs of the areas (bereiche) the person may see. Empty = nothing. */
  bereiche: readonly string[];
  /** Full view (role Verwaltung/IT): additionally sees entries without an area. */
  voll: boolean;
}

export const NO_ACCESS: DbContext = Object.freeze({ bereiche: Object.freeze([]), voll: false });

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** Postgres array literal for uuid[]; rejects anything that is not a UUID. */
export function toUuidArrayLiteral(ids: readonly string[]): string {
  for (const id of ids) {
    if (!UUID.test(id)) throw new Error('Ungültige Bereichs-ID im Kontext');
  }
  return `{${ids.join(',')}}`;
}

/**
 * Runs `fn` inside a transaction whose settings `app.bereiche` and `app.voll` are set
 * locally (like SET LOCAL). They end with the transaction, so a pooled connection never
 * carries a context into the next request.
 */
export async function withContext<T>(
  pool: Pool,
  ctx: DbContext,
  fn: (client: PoolClient) => Promise<T>,
): Promise<T> {
  const bereiche = toUuidArrayLiteral(ctx.bereiche);
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    await client.query(
      "SELECT set_config('app.bereiche', $1, true), set_config('app.voll', $2, true)",
      [bereiche, ctx.voll ? 'on' : 'off'],
    );
    const result = await fn(client);
    await client.query('COMMIT');
    return result;
  } catch (err) {
    await client.query('ROLLBACK').catch(() => undefined);
    throw err;
  } finally {
    client.release();
  }
}
