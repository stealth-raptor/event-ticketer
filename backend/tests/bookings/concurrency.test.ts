import { eq } from 'drizzle-orm';
import request from 'supertest';
import { beforeEach, describe, expect, it } from 'vitest';
import { bookings, events } from '../../src/db/schema.js';
import { whileEventIsLocked } from '../support/locks.js';
import { insertEvent } from '../support/seed-events.js';
import { buildTestApp, now } from '../support/test-app.js';
import { useTestDatabase } from '../support/use-test-database.js';
import { insertUser } from '../support/users.js';

const { db, pool } = useTestDatabase();

// A clock the tests can move while a request is in flight.
let time = now;
const app = buildTestApp({ db, clock: { now: () => time } });

let ada: Awaited<ReturnType<typeof insertUser>>;
beforeEach(async () => {
  time = now;
  ada = await insertUser(db);
});

const book = (eventId: string, tickets = 1) =>
  request(app).post(`/api/events/${eventId}/book`).set(ada.headers).send({ tickets });
const seatsLeft = async (id: string) =>
  (await db.select().from(events).where(eq(events.id, id)))[0]!.seatsAvailable;
const bookedTickets = async () =>
  (await db.select().from(bookings)).reduce((sum, booking) => sum + booking.tickets, 0);

describe('booking under concurrency', { timeout: 90_000 }, () => {
  it('sells exactly 5 seats to 20 parallel requests', async () => {
    const { id } = await insertEvent(db, { totalSeats: 5, seatsAvailable: 5 });

    const responses = await Promise.all(Array.from({ length: 20 }, () => book(id)));

    const answered = (status: number) =>
      responses.filter((response) => response.status === status).length;
    expect({
      created: answered(201),
      refused: answered(409),
      seatsLeft: await seatsLeft(id),
      bookedTickets: await bookedTickets(),
    }).toEqual({ created: 5, refused: 15, seatsLeft: 0, bookedTickets: 5 });
  });

  it('counts the seats as they are once the lock is held', async () => {
    const { id } = await insertEvent(db, { totalSeats: 5, seatsAvailable: 5 });

    const response = await whileEventIsLocked(
      pool,
      id,
      () => book(id),
      (holder) => holder.query('update events set seats_available = 0 where id = $1', [id]),
    );

    expect(response.status).toBe(409);
    expect(await seatsLeft(id)).toBe(0);
    expect(await bookedTickets()).toBe(0);
  });

  it('reads the clock only once the lock is held', async () => {
    const startsAt = new Date(now.getTime() + 1000);
    const { id } = await insertEvent(db, { startsAt });

    const response = await whileEventIsLocked(
      pool,
      id,
      () => book(id),
      // The event starts while the request is still waiting its turn.
      async () => {
        time = startsAt;
      },
    );

    expect(response.status).toBe(409);
    expect(response.body.error.code).toBe('EVENT_STARTED');
    expect(await bookedTickets()).toBe(0);
  });
});
