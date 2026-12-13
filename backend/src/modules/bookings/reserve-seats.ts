import { AppError } from '../../shared/app-error.js';
import type { Clock } from '../../shared/clock.js';
import { eventNotFound } from '../events/events.service.js';
import type { BookingQueries } from './bookings.repository.js';

export const eventStarted = () =>
  new AppError(409, 'EVENT_STARTED', 'This event has already started');

/** Takes seats for a booking or a hold, under the event row lock. */
export async function reserveSeats(
  queries: BookingQueries,
  clock: Clock,
  eventId: string,
  tickets: number,
) {
  // Lock first. The seats and the clock are only meaningful after it: the wait
  // may have outlasted the last seat, or the start of the event.
  const event = await queries.lockEvent(eventId);
  if (!event) throw eventNotFound();

  const now = clock.now();
  if (event.startsAt <= now) throw eventStarted();
  if (tickets > event.seatsAvailable) {
    throw new AppError(409, 'INSUFFICIENT_SEATS', 'Not enough seats available');
  }

  await queries.setSeatsAvailable(eventId, event.seatsAvailable - tickets, now);
  return { event, now };
}
