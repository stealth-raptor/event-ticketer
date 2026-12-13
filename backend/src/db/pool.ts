import pg from 'pg';

/** Creates the TCP connection pool. No connection is opened until first use. */
export function createPool(connectionString: string): pg.Pool {
  const pool = new pg.Pool({
    connectionString,
    max: 10,
    // Neon suspends idle databases, so the first connection can take seconds.
    connectionTimeoutMillis: 15_000,
  });

  // Neon closes idle connections. The pool replaces them, but an unhandled
  // "error" event would crash the process. Log the message only: the error
  // object carries the client, and with it the password.
  pool.on('error', (error) => {
    console.error(`Idle database connection lost: ${error.message}`);
  });

  // That listener is removed while a client is checked out, so each client needs
  // its own. The query in progress still fails and the request gets an error.
  pool.on('connect', (client) => {
    client.on('error', (error) => {
      console.error(`Database connection lost: ${error.message}`);
    });
  });

  return pool;
}
