import type { Clock } from '../../shared/clock.js';
import { AppError } from '../../shared/app-error.js';
import { MAX_PRICE_CENTS, MAX_TOTAL_SEATS } from './events.limits.js';
import type { EventRecord, EventRepository } from './events.repository.js';
import type { CreateEvent, SearchEvents, UpdateEvent } from './events.schemas.js';

// The API speaks decimal prices; the database holds integer cents.
const toCents = (price: number) => Math.round(price * 100);

// No stored price is above the cap, so clamping one cent past it keeps the
// filter's meaning while staying inside the column's range.
const toFilterCents = (price: number | undefined) =>
  price === undefined ? undefined : Math.min(toCents(price), MAX_PRICE_CENTS + 1);

const toPublicEvent = ({ priceCents, createdAt: _c, updatedAt: _u, ...event }: EventRecord) => ({
  ...event,
  price: priceCents / 100,
});

export const eventNotFound = () => new AppError(404, 'EVENT_NOT_FOUND', 'Event not found');

export function createEventService(events: EventRepository, clock: Clock) {
  // An event has started once its start time is reached.
  function requireFuture(startsAt: Date) {
    if (startsAt <= clock.now()) {
      throw new AppError(400, 'VALIDATION_ERROR', 'startsAt must be in the future');
    }
  }

  const eventStarted = () =>
    new AppError(409, 'EVENT_STARTED', 'This event has already started');

  /** Explains why a write on an upcoming event matched no row. */
  async function whyNotWritable(id: string): Promise<AppError> {
    return (await events.findById(id)) ? eventStarted() : eventNotFound();
  }

  return {
    async delete(id: string) {
      if (!(await events.delete(id, clock))) throw eventNotFound();
    },

    async addSeats(id: string, seats: number) {
      const updated = await events.addSeats(id, seats, clock.now());
      if (updated) return toPublicEvent(updated);

      // Nothing matched: find out which condition failed.
      const event = await events.findById(id);
      if (!event) throw eventNotFound();
      if (event.startsAt <= clock.now()) throw eventStarted();
      throw new AppError(
        400,
        'VALIDATION_ERROR',
        `seats would take the event over ${MAX_TOTAL_SEATS} seats`,
      );
    },

    async update(id: string, input: UpdateEvent) {
      // The seat fields exist only so validation can refuse them.
      const { price, totalSeats, seatsAvailable, ...details } = input;
      requireFuture(details.startsAt);
      const updated = await events.updateUpcoming(id, clock.now(), {
        ...details,
        priceCents: toCents(price),
      });
      if (!updated) throw await whyNotWritable(id);
      return toPublicEvent(updated);
    },

    async listUpcoming() {
      return (await events.find({ startsAfter: clock.now() })).map(toPublicEvent);
    },

    async search({ minPrice, maxPrice, ...filters }: SearchEvents) {
      const found = await events.find({
        ...filters,
        // Upcoming only, unless the caller asks for dates from a given point.
        startsAfter: filters.from ? undefined : clock.now(),
        minPriceCents: toFilterCents(minPrice),
        maxPriceCents: toFilterCents(maxPrice),
      });
      return found.map(toPublicEvent);
    },

    async create({ price, ...details }: CreateEvent) {
      requireFuture(details.startsAt);
      const created = await events.create({
        ...details,
        priceCents: toCents(price),
        // A new event has sold nothing, so the two counts start equal.
        totalSeats: details.seatsAvailable,
      });
      return toPublicEvent(created);
    },
  };
}

export type EventService = ReturnType<typeof createEventService>;
