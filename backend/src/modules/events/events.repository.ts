import { asc, gt } from 'drizzle-orm';
import type { Database } from '../../db/client.js';
import { events } from '../../db/schema.js';
import { AppError } from '../../shared/app-error.js';
import { isUniqueViolation } from '../../shared/db-errors.js';

export type EventRecord = typeof events.$inferSelect;
export type NewEvent = typeof events.$inferInsert;

/** Runs a write, turning a clash on the event code into a 409. */
async function rejectTakenCode<T>(write: PromiseLike<T>): Promise<T> {
  try {
    return await write;
  } catch (error) {
    if (isUniqueViolation(error, 'events_event_code_unique')) {
      throw new AppError(409, 'EVENT_CODE_TAKEN', 'An event with this code already exists');
    }
    throw error;
  }
}

/** The only place that queries the events table for event management. */
export function createEventRepository(db: Database) {
  return {
    async findStartingAfter(time: Date): Promise<EventRecord[]> {
      return db
        .select()
        .from(events)
        .where(gt(events.startsAt, time))
        .orderBy(asc(events.startsAt), asc(events.id));
    },

    async create(event: NewEvent): Promise<EventRecord> {
      const [created] = await rejectTakenCode(db.insert(events).values(event).returning());
      return created!;
    },
  };
}

export type EventRepository = ReturnType<typeof createEventRepository>;
