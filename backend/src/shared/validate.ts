import type { z } from 'zod';
import { AppError } from './app-error.js';

/** Parses untrusted input, or throws a 400 that names each bad field. */
export function validate<T>(schema: z.ZodType<T>, input: unknown): T {
  const result = schema.safeParse(input);
  if (result.success) return result.data;

  const problems = result.error.issues.map((issue) =>
    issue.path.length ? `${issue.path.join('.')} ${issue.message}` : issue.message,
  );
  throw new AppError(400, 'VALIDATION_ERROR', problems.join('; '));
}
