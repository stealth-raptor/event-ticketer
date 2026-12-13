import type { Database } from '../../src/db/client.js';
import { bookings } from '../../src/db/schema.js';

type BookingRow = typeof bookings.$inferInsert;

/** Inserts a booking directly. It does not touch the event's seat count. */
export async function insertBooking(
  db: Database,
  values: Pick<BookingRow, 'userId' | 'eventId'> & Partial<BookingRow>,
) {
  const [row] = await db
    .insert(bookings)
    .values({ tickets: 1, unitPriceCents: 4999, totalPriceCents: 4999, ...values })
    .returning();
  return row!;
}
