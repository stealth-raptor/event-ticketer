import type { Database } from '../../db/client.js';
import { events } from '../../db/schema.js';

export type EventRecord = typeof events.$inferSelect;
export type NewEvent = typeof events.$inferInsert;

/** The only place that queries the events table for event management. */
export function createEventRepository(db: Database) {
  return {
    async create(event: NewEvent): Promise<EventRecord> {
      const [created] = await db.insert(events).values(event).returning();
      return created!;
    },
  };
}

export type EventRepository = ReturnType<typeof createEventRepository>;
