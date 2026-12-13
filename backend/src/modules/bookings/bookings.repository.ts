import { and, desc, eq, gt } from 'drizzle-orm';
import type { Database, Transaction } from '../../db/client.js';
import { bookings, events, seatHolds } from '../../db/schema.js';
import type { BookingJob, JobQueue } from '../../queue/job-queue.js';

export type BookingRecord = typeof bookings.$inferSelect;
export type NewBooking = typeof bookings.$inferInsert;
export type HoldRecord = typeof seatHolds.$inferSelect;
export type NewHold = typeof seatHolds.$inferInsert;

/** A user's holds that are neither finished nor out of time. */
const liveHoldsOf = (userId: string, now: Date) =>
  and(eq(seatHolds.userId, userId), eq(seatHolds.status, 'active'), gt(seatHolds.expiresAt, now));

/** The queries that may run inside one booking transaction. */
function bookingQueries(tx: Transaction, jobs: JobQueue) {
  return {
    /** Part of the transaction: no job without the change, and none lost. */
    enqueue: (job: BookingJob) => jobs.enqueue(tx, job),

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

    async findActiveHold(
      userId: string,
      eventId: string,
      now: Date,
    ): Promise<HoldRecord | undefined> {
      const [hold] = await tx
        .select()
        .from(seatHolds)
        .where(and(liveHoldsOf(userId, now), eq(seatHolds.eventId, eventId)));
      return hold;
    },

    async insertHold(hold: NewHold): Promise<HoldRecord> {
      const [created] = await tx.insert(seatHolds).values(hold).returning();
      return created!;
    },

    /** Unlocked. Only the owner and event of a hold never change. */
    async findHold(id: string): Promise<HoldRecord | undefined> {
      const [hold] = await tx.select().from(seatHolds).where(eq(seatHolds.id, id));
      return hold;
    },

    /** Lock the event first, always. */
    async lockHold(id: string): Promise<HoldRecord> {
      const [hold] = await tx.select().from(seatHolds).where(eq(seatHolds.id, id)).for('update');
      return hold!;
    },

    async setHoldStatus(id: string, status: HoldRecord['status']): Promise<void> {
      await tx.update(seatHolds).set({ status }).where(eq(seatHolds.id, id));
    },

    enqueueExpiry: (holdId: string, delaySeconds: number) =>
      jobs.enqueueExpiry(tx, holdId, delaySeconds),

    async insertBooking(booking: NewBooking): Promise<BookingRecord> {
      const [created] = await tx.insert(bookings).values(booking).returning();
      return created!;
    },
  };
}

export type BookingQueries = ReturnType<typeof bookingQueries>;

export function createBookingRepository(db: Database, jobs: JobQueue) {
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

    findActiveHolds(userId: string, now: Date): Promise<HoldRecord[]> {
      return db.select().from(seatHolds).where(liveHoldsOf(userId, now));
    },

    /** Runs `work` in one transaction, rolled back if it throws. */
    transaction<T>(work: (queries: BookingQueries) => Promise<T>): Promise<T> {
      return db.transaction((tx) => work(bookingQueries(tx, jobs)));
    },
  };
}

export type BookingRepository = ReturnType<typeof createBookingRepository>;
