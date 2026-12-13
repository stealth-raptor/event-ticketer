import { sql } from 'drizzle-orm';
import { fromDrizzle, PgBoss } from 'pg-boss';
import { describeError } from '../shared/describe-error.js';
import type { BookingJob, JobQueue } from './job-queue.js';

export const BOOKING_QUEUE = 'booking-notifications';
export const HOLD_QUEUE = 'seat-hold-expiry';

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

  async function ensureQueue(name: string, retryLimit: number) {
    const retries = { retryLimit, retryDelay, retryBackoff: true };
    await boss.createQueue(name, retries);
    // createQueue leaves an existing queue as it was.
    await boss.updateQueue(name, retries);
  }

  async function consume<T>(name: string, handler: (data: T) => Promise<void>) {
    await boss.work<T>(name, { pollingIntervalSeconds }, async (jobs) => {
      try {
        for (const job of jobs) await handler(job.data);
      } catch (error) {
        console.error(`Job from ${name} failed`, describeError(error));
        throw error;
      }
    });
  }

  return {
    async start() {
      await boss.start();
      await ensureQueue(BOOKING_QUEUE, 5);
      // A lost expiry would strand its seats, so it gets longer to succeed.
      await ensureQueue(HOLD_QUEUE, 10);
    },

    async enqueue(tx, job) {
      await boss.send(BOOKING_QUEUE, job, { db: fromDrizzle(tx, sql) });
    },

    work: (handler) => consume<BookingJob>(BOOKING_QUEUE, handler),

    async enqueueExpiry(tx, holdId, delaySeconds) {
      await boss.send(HOLD_QUEUE, { holdId }, {
        db: fromDrizzle(tx, sql),
        startAfter: delaySeconds,
      });
    },

    workExpiry: (handler) =>
      consume<{ holdId: string }>(HOLD_QUEUE, ({ holdId }) => handler(holdId)),

    async stop() {
      await boss.stop({ graceful: true });
    },
  };
}
