import type { Transaction } from '../db/client.js';

/** Ids and a kind only: jobs sit in the database, so they hold no personal data. */
export interface BookingJob {
  bookingId: string;
  type: 'booking_confirmed' | 'booking_cancelled';
}

export interface JobQueue {
  start(): Promise<void>;
  /** Adds the job as part of `tx`: it exists only if the transaction commits. */
  enqueue(tx: Transaction, job: BookingJob): Promise<void>;
  /** Runs `handler` for each job. A job whose handler throws is run again. */
  work(handler: (job: BookingJob) => Promise<void>): Promise<void>;
  /** Schedules a hold's expiry, as part of the transaction that creates it. */
  enqueueExpiry(tx: Transaction, holdId: string, delaySeconds: number): Promise<void>;
  workExpiry(handler: (holdId: string) => Promise<void>): Promise<void>;
  /** Waits for running jobs, then disconnects. */
  stop(): Promise<void>;
}
