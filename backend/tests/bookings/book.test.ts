import { eq } from 'drizzle-orm';
import request from 'supertest';
import { beforeEach, describe, expect, it } from 'vitest';
import { bookings, events } from '../../src/db/schema.js';
import { insertEvent } from '../support/seed-events.js';
import { buildTestApp, now } from '../support/test-app.js';
import { useTestDatabase } from '../support/use-test-database.js';
import { insertUser } from '../support/users.js';

const { db } = useTestDatabase();
const app = buildTestApp({ db });

let ada: Awaited<ReturnType<typeof insertUser>>;
beforeEach(async () => {
  ada = await insertUser(db);
});

const book = (eventId: string, body: object) =>
  request(app).post(`/api/events/${eventId}/book`).set(ada.headers).send(body);
const seatsLeft = async (id: string) =>
  (await db.select().from(events).where(eq(events.id, id)))[0]!.seatsAvailable;
const storedBookings = () => db.select().from(bookings);

describe('POST /api/events/:id/book', () => {
  it('returns 201 with the booking and takes the seats', async () => {
    const { id } = await insertEvent(db, { priceCents: 1999, seatsAvailable: 10 });

    const response = await book(id, { tickets: 3 });

    expect(response.status).toBe(201);
    expect(response.body).toEqual({
      booking: {
        id: expect.any(String),
        eventId: id,
        tickets: 3,
        unitPrice: 19.99,
        totalPrice: 59.97,
        status: 'confirmed',
        bookedAt: now.toISOString(),
        cancelledAt: null,
      },
    });
    expect(await seatsLeft(id)).toBe(7);
    expect(await storedBookings()).toMatchObject([
      { userId: ada.id, eventId: id, tickets: 3, unitPriceCents: 1999, totalPriceCents: 5997 },
    ]);
  });

  it('keeps the price paid when the event price changes later', async () => {
    const { id } = await insertEvent(db, { priceCents: 1000 });
    await book(id, { tickets: 2 }).expect(201);

    await db.update(events).set({ priceCents: 9000 }).where(eq(events.id, id));

    expect(await storedBookings()).toMatchObject([
      { unitPriceCents: 1000, totalPriceCents: 2000 },
    ]);
  });

  it('can take the last seat', async () => {
    const { id } = await insertEvent(db, { seatsAvailable: 2 });

    await book(id, { tickets: 2 }).expect(201);

    expect(await seatsLeft(id)).toBe(0);
  });

  it.each([{}, { tickets: 0 }, { tickets: -1 }, { tickets: 1.5 }, { tickets: '2' }, { tickets: null }])(
    'rejects %o with 400 and changes nothing',
    async (body) => {
      const { id } = await insertEvent(db);

      const response = await book(id, body);

      expect(response.status).toBe(400);
      expect(response.body.error.code).toBe('VALIDATION_ERROR');
      // The field is named exactly once: forms show this text beside the input.
      expect(response.body.error.message).toBe('tickets must be a whole number of at least 1');
      expect(await seatsLeft(id)).toBe(100);
      expect(await storedBookings()).toEqual([]);
    },
  );

  it.each([3, 10_000_000_000])('answers 409 to %d tickets when 2 are left', async (tickets) => {
    const { id } = await insertEvent(db, { seatsAvailable: 2 });

    const response = await book(id, { tickets });

    expect(response.status).toBe(409);
    expect(response.body).toEqual({
      error: { code: 'INSUFFICIENT_SEATS', message: 'Not enough seats available' },
    });
    expect(await seatsLeft(id)).toBe(2);
    expect(await storedBookings()).toEqual([]);
  });

  it('answers 409 for an event starting exactly now', async () => {
    const { id } = await insertEvent(db, { startsAt: now });

    const response = await book(id, { tickets: 1 });

    expect(response.status).toBe(409);
    expect(response.body.error.code).toBe('EVENT_STARTED');
    expect(await seatsLeft(id)).toBe(100);
    expect(await storedBookings()).toEqual([]);
  });

  it.each(['not-a-uuid', '00000000-0000-4000-8000-000000000000'])(
    'answers 404 for the event id %s',
    async (id) => {
      const response = await book(id, { tickets: 1 });

      expect(response.status).toBe(404);
      expect(response.body.error.code).toBe('EVENT_NOT_FOUND');
    },
  );

  it('answers 401 without a token', async () => {
    const { id } = await insertEvent(db);

    await request(app).post(`/api/events/${id}/book`).send({ tickets: 1 }).expect(401);

    expect(await seatsLeft(id)).toBe(100);
  });
});
