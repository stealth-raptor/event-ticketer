import { z } from 'zod';
import { email, password } from '../modules/auth/auth.schemas.js';

// Messages are written by hand so that a rejected value is never echoed back.
const required = 'is required';
const portRange = 'must be a whole number from 1 to 65535';

const databaseUrl = z
  .string({ error: required })
  .regex(/^postgres(ql)?:\/\//, 'must be a postgres:// or postgresql:// connection string');

const envSchema = z.object({
  DATABASE_URL: databaseUrl,
  JWT_SECRET: z
    .string({ error: required })
    .min(32, 'must be at least 32 characters')
    // The value in .env.example is public.
    .refine((secret) => !secret.startsWith('replace-with'), 'must not be the example value'),
  PORT: z.coerce
    .number({ error: portRange })
    .int(portRange)
    .min(1, portRange)
    .max(65535, portRange)
    .default(3000),
});

// Only the seed script needs these, so the server does not require them.
const seedSchema = z.object({
  DATABASE_URL: databaseUrl,
  SEED_ADMIN_EMAIL: email,
  SEED_ADMIN_PASSWORD: password,
});

export type Env = z.infer<typeof envSchema>;

/** Throws an error that names every bad variable. */
function parse<T>(schema: z.ZodType<T>, source: NodeJS.ProcessEnv): T {
  const result = schema.safeParse(source);
  if (result.success) return result.data;

  const problems = result.error.issues.map((issue) => `${issue.path.join('.')} ${issue.message}`);
  throw new Error(`Invalid environment: ${problems.join('; ')}`);
}

/** Turns raw environment variables into typed application configuration. */
export const parseEnv = (source: NodeJS.ProcessEnv): Env => parse(envSchema, source);

/** Configuration for the admin seed script. */
export const parseSeedEnv = (source: NodeJS.ProcessEnv) => parse(seedSchema, source);
