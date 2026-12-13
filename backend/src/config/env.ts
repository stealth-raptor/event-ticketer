import { z } from 'zod';

// Messages are written by hand so that a rejected value is never echoed back.
const required = 'is required';
const portRange = 'must be a whole number from 1 to 65535';

const envSchema = z.object({
  DATABASE_URL: z
    .string({ error: required })
    .regex(/^postgres(ql)?:\/\//, 'must be a postgres:// or postgresql:// connection string'),
  JWT_SECRET: z.string({ error: required }).min(32, 'must be at least 32 characters'),
  PORT: z.coerce
    .number({ error: portRange })
    .int(portRange)
    .min(1, portRange)
    .max(65535, portRange)
    .default(3000),
});

export type Env = z.infer<typeof envSchema>;

/**
 * Turns raw environment variables into typed application configuration.
 * Throws an error that names every bad variable.
 */
export function parseEnv(source: NodeJS.ProcessEnv): Env {
  const result = envSchema.safeParse(source);
  if (result.success) return result.data;

  const problems = result.error.issues.map((issue) => `${issue.path.join('.')} ${issue.message}`);
  throw new Error(`Invalid environment: ${problems.join('; ')}`);
}
