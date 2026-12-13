import { AppError } from '../../shared/app-error.js';
import type { Clock } from '../../shared/clock.js';
import type { BookingQueries, BookingRecord, BookingRepository, NewBooking } from './bookings.repository.js';
import { eventStarted, reserveSeats } from './reserve-seats.js';

export const bookingNotFound = () => new AppError(404, 'BOOKING_NOT_FOUND', 'Booking not found');

export const toPublicBooking = (booking: BookingRecord) => ({
  id: booking.id,
  eventId: booking.eventId,
  tickets: booking.tickets,
  unitPrice: booking.unitPriceCents / 100,
  totalPrice: booking.totalPriceCents / 100,
  status: booking.status,
  bookedAt: booking.bookedAt,
  cancelledAt: booking.cancelledAt,
});

/**
 * Writes a confirmed booking and queues its notification, inside the caller's
 * transaction. The seats must already have been taken. Used by /book and by
 * confirming a hold.
 */
export async function createBooking(
  queries: BookingQueries,
  details: Omit<NewBooking, 'totalPriceCents'>,
) {
  const booking = await queries.insertBooking({
    ...details,
    totalPriceCents: details.unitPriceCents * details.tickets,
  });
  await queries.enqueue({ bookingId: booking.id, type: 'booking_confirmed' });
  return toPublicBooking(booking);
}

export function createBookingService(bookings: BookingRepository, clock: Clock) {
  return {
    async listForUser(userId: string) {
      const rows = await bookings.findByUser(userId);
      return rows.map(({ booking, event }) => {
        const { id, eventCode, name, venue, category, startsAt } = event;
        return {
          ...toPublicBooking(booking),
          event: { id, eventCode, name, venue, category, startsAt },
        };
      });
    },

    async cancel(userId: string, bookingId: string) {
      return bookings.transaction(async (queries) => {
        const found = await queries.findBooking(bookingId);
        if (!found) throw bookingNotFound();
        if (found.userId !== userId) {
          throw new AppError(403, 'FORBIDDEN', 'You can only cancel your own bookings');
        }

        // Same order as booking: the event, then the booking. Status, seats and
        // clock are read only after both locks.
        const event = (await queries.lockEvent(found.eventId))!;
        const booking = await queries.lockBooking(bookingId);
        const now = clock.now();
        if (booking.status === 'cancelled') {
          throw new AppError(409, 'BOOKING_ALREADY_CANCELLED', 'This booking is already cancelled');
        }
        if (event.startsAt <= now) throw eventStarted();

        const restored = event.seatsAvailable + booking.tickets;
        await queries.setSeatsAvailable(event.id, restored, now);
        const cancelled = await queries.markCancelled(bookingId, now);
        await queries.enqueue({ bookingId, type: 'booking_cancelled' });
        return toPublicBooking(cancelled);
      });
    },

    async book(userId: string, eventId: string, tickets: number) {
      return bookings.transaction(async (queries) => {
        const { event, now } = await reserveSeats(queries, clock, eventId, tickets);
        return createBooking(queries, {
          userId,
          eventId,
          tickets,
          // Copied now, so later price changes do not alter what was paid.
          unitPriceCents: event.priceCents,
          bookedAt: now,
        });
      });
    },
  };
}

export type BookingService = ReturnType<typeof createBookingService>;
