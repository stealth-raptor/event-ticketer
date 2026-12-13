import type { Clock } from '../../shared/clock.js';
import { AppError } from '../../shared/app-error.js';
import type { EventRecord, EventRepository } from './events.repository.js';
import type { CreateEvent, SearchEvents } from './events.schemas.js';

// The API speaks decimal prices; the database holds integer cents.
const toCents = (price: number) => Math.round(price * 100);

const toPublicEvent = ({ priceCents, createdAt: _c, updatedAt: _u, ...event }: EventRecord) => ({
  ...event,
  price: priceCents / 100,
});

export function createEventService(events: EventRepository, clock: Clock) {
  // An event has started once its start time is reached.
  function requireFuture(startsAt: Date) {
    if (startsAt <= clock.now()) {
      throw new AppError(400, 'VALIDATION_ERROR', 'startsAt must be in the future');
    }
  }

  return {
    async listUpcoming() {
      return (await events.find({ startsAfter: clock.now() })).map(toPublicEvent);
    },

    async search(filters: SearchEvents) {
      const found = await events.find({ ...filters, startsAfter: clock.now() });
      return found.map(toPublicEvent);
    },

    async create({ price, ...details }: CreateEvent) {
      requireFuture(details.startsAt);
      const created = await events.create({
        ...details,
        priceCents: toCents(price),
        seatsAvailable: details.totalSeats,
      });
      return toPublicEvent(created);
    },
  };
}

export type EventService = ReturnType<typeof createEventService>;
