import type { Database } from '../../db/client.js';
import { notifications } from '../../db/schema.js';
import type { BookingJob } from '../../queue/job-queue.js';

export function createNotificationRepository(db: Database) {
  return {
    /** A job may run more than once, so a repeat changes nothing. */
    async save({ bookingId, type }: BookingJob): Promise<void> {
      await db.insert(notifications).values({ bookingId, type }).onConflictDoNothing();
    },
  };
}
