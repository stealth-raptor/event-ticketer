const UNIQUE_VIOLATION = '23505';

/** True if Postgres refused a row because of the named unique constraint. */
export function isUniqueViolation(error: unknown, constraint: string): boolean {
  // Drizzle wraps the driver's error and keeps it as the cause.
  const cause = (error as { cause?: { code?: unknown; constraint?: unknown } } | null)?.cause;
  return cause?.code === UNIQUE_VIOLATION && cause.constraint === constraint;
}
