import { AppError } from '../../shared/app-error.js';
import type { Clock } from '../../shared/clock.js';
import { eventNotFound } from '../events/events.service.js';
import type { BookingQueries, BookingRepository, HoldRecord } from './bookings.repository.js';
import { createBooking } from './bookings.service.js';
import { eventStarted, reserveSeats } from './reserve-seats.js';

export const HOLD_SECONDS = 5 * 60;

const toPublicHold = (hold: HoldRecord, now: Date) => ({
  id: hold.id,
  eventId: hold.eventId,
  tickets: hold.tickets,
  unitPrice: hold.unitPriceCents / 100,
  totalPrice: (hold.unitPriceCents * hold.tickets) / 100,
  expiresAt: hold.expiresAt,
  // For countdowns: a browser's clock may not agree with this one.
  expiresInSeconds: Math.ceil((hold.expiresAt.getTime() - now.getTime()) / 1000),
});

export const holdNotFound = () => new AppError(404, 'HOLD_NOT_FOUND', 'Hold not found');

const holdExpired = () => new AppError(409, 'HOLD_EXPIRED', 'Your hold has expired');

export function createHoldService(bookings: BookingRepository, clock: Clock) {
  /** Locks the event, then the hold: the one order used everywhere. */
  async function lockActiveHold(queries: BookingQueries, userId: string, holdId: string) {
    const found = await queries.findHold(holdId);
    if (!found) throw holdNotFound();
    if (found.userId !== userId) {
      throw new AppError(403, 'FORBIDDEN', 'You can only use your own holds');
    }

    const event = await queries.lockEvent(found.eventId);
    if (!event) throw eventNotFound();
    // Status and clock are read only after both locks.
    const hold = await queries.lockHold(holdId);
    if (hold.status === 'expired') throw holdExpired();
    if (hold.status !== 'active') {
      throw new AppError(409, 'HOLD_NOT_ACTIVE', 'This hold is no longer active');
    }
    return { event, hold, now: clock.now() };
  }

  return {
    /** The holds a user can still confirm, so a page can offer to resume them. */
    async listActive(userId: string) {
      const now = clock.now();
      return (await bookings.findActiveHolds(userId, now)).map((hold) => toPublicHold(hold, now));
    },

    async confirm(userId: string, holdId: string) {
      return bookings.transaction(async (queries) => {
        const { event, hold, now } = await lockActiveHold(queries, userId, holdId);
        // The expiry job may run late, so the time is checked here too.
        if (hold.expiresAt <= now) throw holdExpired();
        if (event.startsAt <= now) throw eventStarted();

        await queries.setHoldStatus(holdId, 'confirmed');
        // The seats were taken when the hold was made.
        return createBooking(queries, {
          userId,
          eventId: hold.eventId,
          tickets: hold.tickets,
          unitPriceCents: hold.unitPriceCents,
          bookedAt: now,
        });
      });
    },

    /**
     * Run by the queue, possibly more than once. Only an active hold still owns
     * seats, and its status is read under the lock, so they return once.
     */
    async expire(holdId: string): Promise<void> {
      await bookings.transaction(async (queries) => {
        const found = await queries.findHold(holdId);
        if (!found) return;
        const event = await queries.lockEvent(found.eventId);
        if (!event) return;
        const hold = await queries.lockHold(holdId);
        if (hold.status !== 'active') return;

        const now = clock.now();
        const secondsLeft = Math.ceil((hold.expiresAt.getTime() - now.getTime()) / 1000);
        // The job is timed by the database, which may run ahead of this clock.
        if (secondsLeft > 0) {
          await queries.enqueueExpiry(holdId, secondsLeft);
          return;
        }

        await queries.setHoldStatus(holdId, 'expired');
        await queries.setSeatsAvailable(event.id, event.seatsAvailable + hold.tickets, now);
      });
    },

    async release(userId: string, holdId: string): Promise<void> {
      await bookings.transaction(async (queries) => {
        const { event, hold, now } = await lockActiveHold(queries, userId, holdId);
        await queries.setHoldStatus(holdId, 'released');
        await queries.setSeatsAvailable(event.id, event.seatsAvailable + hold.tickets, now);
      });
    },

    async create(userId: string, eventId: string, tickets: number) {
      return bookings.transaction(async (queries) => {
        // Under the event lock, so requests arriving together cannot each make one.
        if (!(await queries.lockEvent(eventId))) throw eventNotFound();
        const existing = await queries.findActiveHold(userId, eventId, clock.now());
        if (existing) return { hold: toPublicHold(existing, clock.now()), created: false };

        const { event, now } = await reserveSeats(queries, clock, eventId, tickets);
        const hold = await queries.insertHold({
          userId,
          eventId,
          tickets,
          unitPriceCents: event.priceCents,
          expiresAt: new Date(now.getTime() + HOLD_SECONDS * 1000),
        });
        await queries.enqueueExpiry(hold.id, HOLD_SECONDS);
        return { hold: toPublicHold(hold, now), created: true };
      });
    },
  };
}

export type HoldService = ReturnType<typeof createHoldService>;
