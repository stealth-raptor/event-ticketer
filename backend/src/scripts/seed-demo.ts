// Adds demo events for trying the app out. Safe to run again.
import { createDatabase } from '../db/client.js';
import { createEventRepository } from '../modules/events/events.repository.js';
import { seedDemoEvents } from '../modules/events/seed-demo.js';
import { describeError } from '../shared/describe-error.js';

const url = process.env.DATABASE_URL;
if (!url) {
  console.error('Invalid environment: DATABASE_URL is required');
  process.exit(1);
}

const { db, pool } = createDatabase(url);
try {
  await seedDemoEvents(createEventRepository(db), new Date());
  console.log('Demo events are ready');
} catch (error) {
  console.error('Seeding failed', describeError(error));
  process.exitCode = 1;
} finally {
  await pool.end();
}
