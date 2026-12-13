import { sql } from 'drizzle-orm';
import { describe, expect, it } from 'vitest';
import { clearTables } from '../support/clear-tables.js';
import { useTestDatabase } from '../support/use-test-database.js';

const { db, pool } = useTestDatabase();

describe('test database', () => {
  it('runs interactive transactions with row locks', async () => {
    const value = await db.transaction(async (tx) => {
      const { rows } = await tx.execute(sql`select n from (values (1)) as t(n)`);
      // A second statement in the same transaction, decided by the first.
      await tx.execute(sql`select pg_advisory_xact_lock(${rows[0]!.n})`);
      return rows[0]!.n;
    });

    expect(value).toBe(1);
  });

  it('can be emptied between tests', async () => {
    await pool.query('create table if not exists scratch (id serial primary key)');
    try {
      await pool.query('insert into scratch default values');

      await clearTables(pool);

      const { rows } = await pool.query('select count(*)::int as count from scratch');
      expect(rows[0].count).toBe(0);
    } finally {
      await pool.query('drop table scratch');
    }
  });
});
