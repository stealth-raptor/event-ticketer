// Runs once per test run, before any test file.
import { existsSync } from 'node:fs';
import { migrate } from 'drizzle-orm/node-postgres/migrator';
import type { TestProject } from 'vitest/node';
import { createDatabase } from '../../src/db/client.js';
import { resolveTestDatabaseUrl } from './test-database-url.js';

declare module 'vitest' {
  interface ProvidedContext {
    testDatabaseUrl: string;
  }
}

export default async function setup(project: TestProject): Promise<void> {
  // Vitest does not read .env. Variables already set take precedence.
  if (existsSync('.env')) process.loadEnvFile('.env');
  const url = resolveTestDatabaseUrl(process.env);

  // The pool's connection timeout covers a Neon cold start.
  const { db, pool } = createDatabase(url);
  try {
    await migrate(db, { migrationsFolder: './drizzle' });
  } finally {
    await pool.end();
  }

  project.provide('testDatabaseUrl', url);
}
