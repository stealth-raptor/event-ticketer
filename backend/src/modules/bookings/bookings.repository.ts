import { desc, eq } from 'drizzle-orm';
import type { Database } from '../../db/client.js';
import { bookings, events } from '../../db/schema.js';

type Transaction = Parameters<Parameters<Database['transaction']>[0]>[0];
export type BookingRecord = typeof bookings.$inferSelect;
export type NewBooking = typeof bookings.$inferInsert;

/** The queries that may run inside one booking transaction. */
function bookingQueries(tx: Transaction) {
  return {
    /**
     * SELECT ... FOR UPDATE: waits for other holders of this event, then returns
     * the row as they left it. The lock lasts until the transaction ends.
     */
    async lockEvent(id: string) {
      const [event] = await tx.select().from(events).where(eq(events.id, id)).for('update');
      return event;
    },

    /** Unlocked. Only the owner and event of a booking never change. */
    async findBooking(id: string): Promise<BookingRecord | undefined> {
      const [booking] = await tx.select().from(bookings).where(eq(bookings.id, id));
      return booking;
    },

    /** Lock the event first, always, so that two transactions cannot deadlock. */
    async lockBooking(id: string): Promise<BookingRecord> {
      const [booking] = await tx.select().from(bookings).where(eq(bookings.id, id)).for('update');
      return booking!;
    },

    async markCancelled(id: string, now: Date): Promise<BookingRecord> {
      const [cancelled] = await tx
        .update(bookings)
        .set({ status: 'cancelled', cancelledAt: now })
        .where(eq(bookings.id, id))
        .returning();
      return cancelled!;
    },

    async setSeatsAvailable(eventId: string, seatsAvailable: number, now: Date): Promise<void> {
      await tx
        .update(events)
        .set({ seatsAvailable, updatedAt: now })
        .where(eq(events.id, eventId));
    },

    async insertBooking(booking: NewBooking): Promise<BookingRecord> {
      const [created] = await tx.insert(bookings).values(booking).returning();
      return created!;
    },
  };
}

export type BookingQueries = ReturnType<typeof bookingQueries>;

export function createBookingRepository(db: Database) {
  return {
    /** A user's bookings with their events, newest first. */
    findByUser(userId: string) {
      return db
        .select({ booking: bookings, event: events })
        .from(bookings)
        .innerJoin(events, eq(bookings.eventId, events.id))
        .where(eq(bookings.userId, userId))
        .orderBy(desc(bookings.bookedAt), desc(bookings.id));
    },

    /** Runs `work` in one transaction, rolled back if it throws. */
    transaction<T>(work: (queries: BookingQueries) => Promise<T>): Promise<T> {
      return db.transaction((tx) => work(bookingQueries(tx)));
    },
  };
}

export type BookingRepository = ReturnType<typeof createBookingRepository>;
