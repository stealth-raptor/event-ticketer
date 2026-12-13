import { drizzle } from 'drizzle-orm/node-postgres';
import { createPool } from './pool.js';

/** Drizzle on node-postgres, which gives interactive transactions and row locks. */
export function createDatabase(connectionString: string) {
  const pool = createPool(connectionString);
  return { db: drizzle(pool), pool };
}

export type Database = ReturnType<typeof createDatabase>['db'];
export type Transaction = Parameters<Parameters<Database['transaction']>[0]>[0];
