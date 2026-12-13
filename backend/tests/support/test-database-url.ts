/**
 * Identifies which database a connection string points at, ignoring credentials,
 * options and Neon's "-pooler" host alias.
 */
function databaseIdentity(name: string, connectionString: string): string {
  // Node's own parse error carries the input, password included, so replace it.
  if (!URL.canParse(connectionString)) {
    throw new Error(`${name} is not a valid connection string`);
  }
  const { hostname, port, pathname } = new URL(connectionString);
  const host = hostname.toLowerCase().replace(/^([^.]+)-pooler(?=\.)/, '$1');
  return `${host}:${port || '5432'}${pathname}`;
}

/** Returns the database the tests may wipe, or throws if that would be unsafe. */
export function resolveTestDatabaseUrl(env: NodeJS.ProcessEnv): string {
  const { DATABASE_URL: devUrl, TEST_DATABASE_URL: testUrl } = env;

  if (!testUrl) throw new Error('TEST_DATABASE_URL is required to run database tests');

  const testDatabase = databaseIdentity('TEST_DATABASE_URL', testUrl);
  if (devUrl && databaseIdentity('DATABASE_URL', devUrl) === testDatabase) {
    throw new Error('TEST_DATABASE_URL must not be the same database as DATABASE_URL');
  }

  return testUrl;
}
