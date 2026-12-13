import { eq } from 'drizzle-orm';
import request from 'supertest';
import { beforeEach, describe, expect, it } from 'vitest';
import { bookings, events } from '../../src/db/schema.js';
import { whileEventIsLocked } from '../support/locks.js';
import { insertBooking } from '../support/seed-bookings.js';
import { insertEvent } from '../support/seed-events.js';
import { buildTestApp, now } from '../support/test-app.js';
import { useTestDatabase } from '../support/use-test-database.js';
import { insertUser } from '../support/users.js';

const { db, pool } = useTestDatabase();

let time = now;
const app = buildTestApp({ db, clock: { now: () => time } });

type User = Awaited<ReturnType<typeof insertUser>>;
let ada: User;
beforeEach(async () => {
  time = now;
  ada = await insertUser(db);
});

const cancel = (bookingId: string, user: User = ada) =>
  request(app).post(`/api/bookings/${bookingId}/cancel`).set(user.headers);

const storedEvent = async (id: string) =>
  (await db.select().from(events).where(eq(events.id, id)))[0]!;
const storedBooking = async (id: string) =>
  (await db.select().from(bookings).where(eq(bookings.id, id)))[0]!;

/** An event with 10 seats, of which Ada holds `tickets`. */
async function bookedEvent(tickets = 3, startsAt = new Date('2026-06-01T19:00:00Z')) {
  const event = await insertEvent(db, {
    totalSeats: 10,
    seatsAvailable: 10 - tickets,
    startsAt,
  });
  const booking = await insertBooking(db, { userId: ada.id, eventId: event.id, tickets });
  return { eventId: event.id, bookingId: booking.id };
}

/** The status, seat count and booking state, to show a rejection changed nothing. */
async function state({ eventId, bookingId }: { eventId: string; bookingId: string }) {
  const { seatsAvailable } = await storedEvent(eventId);
  const { status } = await storedBooking(bookingId);
  return { seatsAvailable, status };
}

describe('POST /api/bookings/:id/cancel', () => {
  it('cancels the booking and returns its seats', async () => {
    const ids = await bookedEvent(3);

    const response = await cancel(ids.bookingId);

    expect(response.status).toBe(200);
    expect(response.body.booking).toMatchObject({
      id: ids.bookingId,
      tickets: 3,
      status: 'cancelled',
      cancelledAt: now.toISOString(),
    });
    expect(await state(ids)).toEqual({ seatsAvailable: 10, status: 'cancelled' });
  });

  it.each(['user', 'admin'] as const)('answers 403 to another %s', async (role) => {
    const ids = await bookedEvent();
    const other = await insertUser(db, 'other@example.com', role);

    const response = await cancel(ids.bookingId, other);

    expect(response.status).toBe(403);
    expect(response.body).toEqual({
      error: { code: 'FORBIDDEN', message: 'You can only cancel your own bookings' },
    });
    expect(await state(ids)).toEqual({ seatsAvailable: 7, status: 'confirmed' });
  });

  it('answers 409 once the event has started', async () => {
    const ids = await bookedEvent(3, now);

    const response = await cancel(ids.bookingId);

    expect(response.status).toBe(409);
    expect(response.body.error.code).toBe('EVENT_STARTED');
    expect(await state(ids)).toEqual({ seatsAvailable: 7, status: 'confirmed' });
  });

  it('answers 409 to a second cancel and returns the seats only once', async () => {
    const ids = await bookedEvent();
    await cancel(ids.bookingId).expect(200);

    const response = await cancel(ids.bookingId);

    expect(response.status).toBe(409);
    expect(response.body.error.code).toBe('BOOKING_ALREADY_CANCELLED');
    expect(await state(ids)).toEqual({ seatsAvailable: 10, status: 'cancelled' });
  });

  it.each(['not-a-uuid', '00000000-0000-4000-8000-000000000000'])(
    'answers 404 for the booking id %s',
    async (id) => {
      const response = await cancel(id);

      expect(response.status).toBe(404);
      expect(response.body.error.code).toBe('BOOKING_NOT_FOUND');
    },
  );

  it('answers 401 without a token', async () => {
    const ids = await bookedEvent();

    await request(app).post(`/api/bookings/${ids.bookingId}/cancel`).expect(401);

    expect(await state(ids)).toEqual({ seatsAvailable: 7, status: 'confirmed' });
  });
});

describe('cancelling under concurrency', { timeout: 90_000 }, () => {
  it('returns the seats once when the same booking is cancelled in parallel', async () => {
    const ids = await bookedEvent(3);

    const responses = await Promise.all(Array.from({ length: 5 }, () => cancel(ids.bookingId)));

    expect(responses.map((response) => response.status).sort()).toEqual([200, 409, 409, 409, 409]);
    expect(await state(ids)).toEqual({ seatsAvailable: 10, status: 'cancelled' });
  });

  it('keeps total = available + confirmed tickets with bookings and cancels mixed', async () => {
    const { id: eventId } = await insertEvent(db, { totalSeats: 6, seatsAvailable: 2 });
    const held = [];
    for (let i = 0; i < 4; i += 1) {
      held.push(await insertBooking(db, { userId: ada.id, eventId }));
    }
    const book = () =>
      request(app).post(`/api/events/${eventId}/book`).set(ada.headers).send({ tickets: 1 });

    const [cancels, books] = await Promise.all([
      Promise.all(held.map(({ id }) => cancel(id))),
      Promise.all(Array.from({ length: 6 }, book)),
    ]);

    // No deadlocks: a deadlock would surface as a 500.
    expect(cancels.map((response) => response.status)).toEqual([200, 200, 200, 200]);
    expect(books.filter((response) => ![201, 409].includes(response.status))).toEqual([]);
    const { totalSeats, seatsAvailable } = await storedEvent(eventId);
    const confirmed = (await db.select().from(bookings))
      .filter((booking) => booking.status === 'confirmed')
      .reduce((sum, booking) => sum + booking.tickets, 0);
    expect(seatsAvailable + confirmed).toBe(totalSeats);
  });

  it('reads the clock only once the event lock is held', async () => {
    const startsAt = new Date(now.getTime() + 1000);
    const ids = await bookedEvent(3, startsAt);

    const response = await whileEventIsLocked(
      pool,
      ids.eventId,
      () => cancel(ids.bookingId),
      async () => {
        time = startsAt;
      },
    );

    expect(response.status).toBe(409);
    expect(await state(ids)).toEqual({ seatsAvailable: 7, status: 'confirmed' });
  });
});
