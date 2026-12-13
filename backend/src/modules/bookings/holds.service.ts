import type { Clock } from '../../shared/clock.js';
import type { BookingRepository, HoldRecord } from './bookings.repository.js';
import { reserveSeats } from './reserve-seats.js';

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

export function createHoldService(bookings: BookingRepository, clock: Clock) {
  return {
    async create(userId: string, eventId: string, tickets: number) {
      return bookings.transaction(async (queries) => {
        const { event, now } = await reserveSeats(queries, clock, eventId, tickets);
        const hold = await queries.insertHold({
          userId,
          eventId,
          tickets,
          unitPriceCents: event.priceCents,
          expiresAt: new Date(now.getTime() + HOLD_SECONDS * 1000),
        });
        await queries.enqueueExpiry(hold.id, HOLD_SECONDS);
        return toPublicHold(hold, now);
      });
    },
  };
}

export type HoldService = ReturnType<typeof createHoldService>;
