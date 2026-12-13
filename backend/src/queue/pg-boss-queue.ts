import { sql } from 'drizzle-orm';
import { fromDrizzle, PgBoss } from 'pg-boss';
import { describeError } from '../shared/describe-error.js';
import type { BookingJob, JobQueue } from './job-queue.js';

export const BOOKING_QUEUE = 'booking-notifications';

export interface QueueSettings {
  /** Seconds before the first retry; later ones wait longer. */
  retryDelay?: number;
  pollingIntervalSeconds?: number;
}

/** pg-boss on the application's database, in its own "pgboss" schema. */
export function createPgBossQueue(
  connectionString: string,
  { retryDelay = 30, pollingIntervalSeconds = 2 }: QueueSettings = {},
): JobQueue {
  const boss = new PgBoss({ connectionString, max: 3 });
  // Without a listener an "error" event would crash the process.
  boss.on('error', (error) => console.error(`Job queue error: ${error.message}`));

  return {
    async start() {
      await boss.start();
      const retries = { retryLimit: 5, retryDelay, retryBackoff: true };
      await boss.createQueue(BOOKING_QUEUE, retries);
      // createQueue leaves an existing queue as it was.
      await boss.updateQueue(BOOKING_QUEUE, retries);
    },

    async enqueue(tx, job) {
      await boss.send(BOOKING_QUEUE, job, { db: fromDrizzle(tx, sql) });
    },

    async work(handler) {
      await boss.work<BookingJob>(BOOKING_QUEUE, { pollingIntervalSeconds }, async (jobs) => {
        try {
          for (const job of jobs) await handler(job.data);
        } catch (error) {
          console.error('Booking job failed', describeError(error));
          throw error;
        }
      });
    },

    async stop() {
      await boss.stop({ graceful: true });
    },
  };
}
