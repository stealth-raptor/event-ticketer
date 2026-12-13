import type { EventRecord, EventRepository } from './events.repository.js';
import type { CreateEvent } from './events.schemas.js';

// The API speaks decimal prices; the database holds integer cents.
const toCents = (price: number) => Math.round(price * 100);

const toPublicEvent = ({ priceCents, createdAt: _c, updatedAt: _u, ...event }: EventRecord) => ({
  ...event,
  price: priceCents / 100,
});

export function createEventService(events: EventRepository) {
  return {
    async create({ price, ...details }: CreateEvent) {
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
