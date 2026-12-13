const UNIQUE_VIOLATION = '23505';
const FOREIGN_KEY_VIOLATION = '23503';

function violates(error: unknown, code: string, constraint: string): boolean {
  // Drizzle wraps the driver's error and keeps it as the cause.
  const cause = (error as { cause?: { code?: unknown; constraint?: unknown } } | null)?.cause;
  return cause?.code === code && cause.constraint === constraint;
}

/** True if Postgres refused a row because of the named unique constraint. */
export const isUniqueViolation = (error: unknown, constraint: string) =>
  violates(error, UNIQUE_VIOLATION, constraint);

/** True if the named foreign key blocked the write. */
export const isForeignKeyViolation = (error: unknown, constraint: string) =>
  violates(error, FOREIGN_KEY_VIOLATION, constraint);
