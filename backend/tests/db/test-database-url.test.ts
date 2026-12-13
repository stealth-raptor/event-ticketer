import { describe, expect, it } from 'vitest';
import { resolveTestDatabaseUrl } from '../support/test-database-url.js';

const dev = 'postgresql://app:hunter2@ep-blue-123.aws.neon.tech/tickets?sslmode=require';
const test = 'postgresql://app:hunter2@ep-blue-123.aws.neon.tech/tickets_test?sslmode=require';

describe('resolveTestDatabaseUrl', () => {
  it('returns TEST_DATABASE_URL when it points at its own database', () => {
    expect(resolveTestDatabaseUrl({ DATABASE_URL: dev, TEST_DATABASE_URL: test })).toBe(test);
  });

  it.each([undefined, ''])('refuses when TEST_DATABASE_URL is %j', (value) => {
    expect(() => resolveTestDatabaseUrl({ DATABASE_URL: dev, TEST_DATABASE_URL: value })).toThrow(
      'TEST_DATABASE_URL is required',
    );
  });

  // The tests wipe their database, so another spelling of the dev one must not slip through.
  it.each([
    ['the identical string', dev],
    ['the pooler host', dev.replace('ep-blue-123', 'ep-blue-123-pooler')],
    ['another user and options', 'postgres://other:pw@ep-blue-123.aws.neon.tech:5432/tickets'],
    ['different letter case in the host', dev.replace('neon.tech', 'NEON.TECH')],
  ])('refuses the development database given as %s', (_label, value) => {
    expect(() => resolveTestDatabaseUrl({ DATABASE_URL: dev, TEST_DATABASE_URL: value })).toThrow(
      'TEST_DATABASE_URL must not be the same database as DATABASE_URL',
    );
  });

  it('never prints the connection string', () => {
    expect(() =>
      resolveTestDatabaseUrl({ DATABASE_URL: dev, TEST_DATABASE_URL: dev }),
    ).not.toThrow(/hunter2/);
  });

  // Node's "Invalid URL" error carries its input, which the test runner would print.
  it.each(['DATABASE_URL', 'TEST_DATABASE_URL'])('names %s if it is not a URL', (name) => {
    const env = { DATABASE_URL: dev, TEST_DATABASE_URL: test, [name]: 'hunter2 is not a url' };

    let thrown: unknown;
    try {
      resolveTestDatabaseUrl(env);
    } catch (error) {
      thrown = error;
    }

    expect(thrown).toEqual(new Error(`${name} is not a valid connection string`));
    expect(JSON.stringify(Object.entries(thrown as object))).not.toContain('hunter2');
  });
});
