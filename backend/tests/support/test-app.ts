import { createApp, type AppDependencies } from '../../src/app.js';
import { createDatabase } from '../../src/db/client.js';
import { noQueue } from './no-queue.js';

export const testSecret = 'test-secret-that-is-at-least-32-characters';
export const now = new Date('2026-01-01T12:00:00Z');
export const fixedClock = { now: () => now };

/** The real app with test dependencies. Pass `db` for tests that query it. */
export function buildTestApp(overrides: Partial<AppDependencies> = {}) {
  return createApp({
    clock: fixedClock,
    jwtSecret: testSecret,
    jobs: noQueue,
    // Pools connect on first query, so this one is never opened by accident.
    db: createDatabase('postgresql://nobody@localhost:1/none').db,
    ...overrides,
  });
}
