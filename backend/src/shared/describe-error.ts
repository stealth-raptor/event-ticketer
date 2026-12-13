/** What may be logged about an error. Anything not listed here stays out. */
export interface ErrorSummary {
  type: string;
  code?: string;
  constraint?: string;
  table?: string;
  at?: string[];
  cause?: ErrorSummary;
}

const MAX_CAUSE_DEPTH = 3;

/** The stack without its message, which can quote query params. */
function stackFrames({ stack, message }: Error): string[] {
  const messageStart = stack?.indexOf(message) ?? -1;
  // If the message cannot be located it cannot be cut out, so log no stack.
  if (!stack || messageStart < 0) return [];

  return stack
    .slice(messageStart + message.length)
    .split('\n')
    .map((line) => line.trim())
    .filter((line) => line.startsWith('at '));
}

/**
 * Reduces an error to fields that cannot carry user data. Messages, details and
 * params are dropped on purpose: Drizzle and Postgres put values in them.
 */
export function describeError(error: unknown, depth = 0): ErrorSummary {
  if (!(error instanceof Error)) return { type: typeof error };

  const { code, constraint, table } = error as Error & Record<string, unknown>;
  const summary: ErrorSummary = { type: error.constructor.name, at: stackFrames(error) };

  if (typeof code === 'string') summary.code = code;
  if (typeof constraint === 'string') summary.constraint = constraint;
  if (typeof table === 'string') summary.table = table;
  if (error.cause && depth < MAX_CAUSE_DEPTH) {
    summary.cause = describeError(error.cause, depth + 1);
  }
  return summary;
}
