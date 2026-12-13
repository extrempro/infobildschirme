import type { Pool, PoolClient } from 'pg';

/** Access context of one request; decides what Row Level Security lets through. */
export interface DbContext {
  /** IDs of the areas (bereiche) the person may see. Empty = nothing. */
  bereiche: readonly string[];
  /** Full view (role Verwaltung/IT): additionally sees entries without an area. */
  voll: boolean;
  /** Locations of the role „Bildschirme pflegen“: their screens, whatever the area. */
  standorte?: readonly string[];
  /**
   * Areas of the role „Wegweiser schalten“ (from 0.74.0): read wayfinding views there and
   * switch them, nothing else (own setting, so the policies of other tables do not apply).
   */
  schalten?: readonly string[];
  /**
   * Areas of the role „Hinweise schreiben“ (from 0.76.0): read playlists released for notes
   * there and write notes, nothing else.
   */
  hinweise?: readonly string[];
}

export const NO_ACCESS: DbContext = Object.freeze({
  bereiche: Object.freeze([]),
  voll: false,
  standorte: Object.freeze([]),
});

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** Postgres array literal for uuid[]; rejects anything that is not a UUID. */
export function toUuidArrayLiteral(ids: readonly string[]): string {
  for (const id of ids) {
    if (!UUID.test(id)) throw new Error('Ungültige ID im Kontext');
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
  const standorte = toUuidArrayLiteral(ctx.standorte ?? []);
  const schalten = toUuidArrayLiteral(ctx.schalten ?? []);
  const hinweise = toUuidArrayLiteral(ctx.hinweise ?? []);
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    await client.query(
      "SELECT set_config('app.bereiche', $1, true), set_config('app.voll', $2, true), set_config('app.standorte', $3, true), set_config('app.schalt_bereiche', $4, true), set_config('app.hinweis_bereiche', $5, true)",
      [bereiche, ctx.voll ? 'on' : 'off', standorte, schalten, hinweise],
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
