// Creates the first admin from SEED_ADMIN_EMAIL and SEED_ADMIN_PASSWORD.
import { parseSeedEnv } from '../config/env.js';
import { createDatabase } from '../db/client.js';
import { createUserRepository } from '../modules/auth/auth.repository.js';
import { seedAdmin } from '../modules/auth/seed-admin.js';
import { AppError } from '../shared/app-error.js';
import { describeError } from '../shared/describe-error.js';

async function main(): Promise<void> {
  const env = parseSeedEnv(process.env);
  const { db, pool } = createDatabase(env.DATABASE_URL);

  try {
    const outcome = await seedAdmin(createUserRepository(db), {
      email: env.SEED_ADMIN_EMAIL,
      password: env.SEED_ADMIN_PASSWORD,
    });
    console.log(outcome === 'created' ? 'Admin created' : 'Admin already exists, nothing changed');
  } catch (error) {
    if (error instanceof AppError) console.error(error.message);
    // Database errors quote values, so only their safe fields are printed.
    else console.error('Seeding failed', describeError(error));
    process.exitCode = 1;
  } finally {
    await pool.end();
  }
}

// Only configuration errors reach here, and their messages hold no values.
main().catch((error: Error) => {
  console.error(error.message);
  process.exitCode = 1;
});
