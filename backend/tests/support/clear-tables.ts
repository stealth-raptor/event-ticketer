import pg from 'pg';

/** Empties every application table. Drizzle's migration log lives in another schema. */
export async function clearTables(pool: pg.Pool): Promise<void> {
  const { rows } = await pool.query<{ tablename: string }>(
    "select tablename from pg_tables where schemaname = 'public'",
  );
  if (rows.length === 0) return;

  const tables = rows.map(({ tablename }) => pg.escapeIdentifier(tablename)).join(', ');
  await pool.query(`truncate table ${tables} restart identity cascade`);
}
