import { afterAll, beforeEach, inject } from 'vitest';
import { createDatabase } from '../../src/db/client.js';
import { clearTables } from './clear-tables.js';

/** Call at the top of a test file: each test then starts with empty tables. */
export function useTestDatabase() {
  const connection = createDatabase(inject('testDatabaseUrl'));

  beforeEach(() => clearTables(connection.pool));
  afterAll(() => connection.pool.end());

  return connection;
}
