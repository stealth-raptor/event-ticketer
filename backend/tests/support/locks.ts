import type pg from 'pg';

/** Resolves once some query in this database is waiting for a lock. */
export async function waitForBlockedQuery(pool: pg.Pool): Promise<void> {
  const deadline = Date.now() + 15_000;
  while (Date.now() < deadline) {
    const { rows } = await pool.query(
      "select 1 from pg_stat_activity where datname = current_database() and wait_event_type = 'Lock'",
    );
    if (rows.length > 0) return;
  }
  throw new Error('No query started waiting for a lock');
}

/**
 * Runs `request` while another transaction holds the event row, lets `whileBlocked`
 * change the world, then releases the lock and returns the response.
 */
export async function whileEventIsLocked<T>(
  pool: pg.Pool,
  eventId: string,
  request: () => PromiseLike<T>,
  whileBlocked: (holder: pg.PoolClient) => Promise<unknown>,
): Promise<T> {
  const holder = await pool.connect();
  try {
    await holder.query('begin');
    await holder.query('select 1 from events where id = $1 for update', [eventId]);
    // Calling then() is what sends a supertest request.
    const response = Promise.resolve(request().then((value) => value));
    await waitForBlockedQuery(pool);
    await whileBlocked(holder);
    await holder.query('commit');
    return await response;
  } finally {
    // A no-op after a commit; frees the lock if anything above threw.
    await holder.query('rollback');
    holder.release();
  }
}
