import type { Database } from '../../src/db/client.js';
import { events } from '../../src/db/schema.js';

type EventRow = typeof events.$inferInsert;

/** Inserts straight into the table, so tests can have events the API refuses. */
export async function insertEvent(db: Database, overrides: Partial<EventRow> = {}) {
  const [row] = await db
    .insert(events)
    .values({
      eventCode: 'ROCK-1',
      name: 'Rock Night',
      venue: 'Town Hall',
      category: 'concert',
      startsAt: new Date('2026-06-01T19:00:00Z'),
      priceCents: 4999,
      totalSeats: 100,
      seatsAvailable: 100,
      ...overrides,
    })
    .returning();
  return row!;
}
