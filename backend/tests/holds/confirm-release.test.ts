import { eq } from 'drizzle-orm';
import request from 'supertest';
import { beforeEach, describe, expect, it } from 'vitest';
import { bookings, events, seatHolds } from '../../src/db/schema.js';
import type { BookingJob, JobQueue } from '../../src/queue/job-queue.js';
import { whileEventIsLocked } from '../support/locks.js';
import { noQueue } from '../support/no-queue.js';
import { insertEvent } from '../support/seed-events.js';
import { expectSeatsToAddUp } from '../support/seats.js';
import { buildTestApp, now } from '../support/test-app.js';
import { useTestDatabase } from '../support/use-test-database.js';
import { insertUser } from '../support/users.js';

const { db, pool } = useTestDatabase();

// A clock and a queue the tests can watch and move.
let time = now;
let queued: BookingJob[] = [];
const jobs: JobQueue = {
  ...noQueue,
  enqueue: async (_tx, job) => {
    queued.push(job);
  },
};
const app = buildTestApp({ db, jobs, clock: { now: () => time } });
const expiry = new Date(now.getTime() + 300_000);

let ada: Awaited<ReturnType<typeof insertUser>>;
let eventId: string;
beforeEach(async () => {
  time = now;
  queued = [];
  ada = await insertUser(db);
  eventId = (await insertEvent(db, { priceCents: 1999, totalSeats: 10, seatsAvailable: 10 })).id;
});

const post = (path: string, user = ada) => request(app).post(`/api${path}`).set(user.headers);
const hold = async (tickets = 2, user = ada): Promise<string> =>
  (await post(`/events/${eventId}/hold`, user).send({ tickets }).expect(201)).body.hold.id;
const confirm = (id: string, user = ada) => post(`/holds/${id}/confirm`, user);
const release = (id: string, user = ada) => post(`/holds/${id}/release`, user);
const seats = () => expectSeatsToAddUp(db, eventId);
const holdStatus = async (id: string) =>
  (await db.select().from(seatHolds).where(eq(seatHolds.id, id)))[0]!.status;

describe('POST /api/holds/:id/confirm', () => {
  it('books the held seats at the held price and queues the notification', async () => {
    const id = await hold(3);
    await db.update(events).set({ priceCents: 5000 }).where(eq(events.id, eventId));

    const response = await confirm(id).expect(201);

    expect(response.body.booking).toMatchObject({
      eventId,
      tickets: 3,
      unitPrice: 19.99,
      totalPrice: 59.97,
      status: 'confirmed',
    });
    expect(await seats()).toEqual({ available: 7, sold: 3, held: 0 });
    expect(await holdStatus(id)).toBe('confirmed');
    expect(queued).toEqual([{ bookingId: response.body.booking.id, type: 'booking_confirmed' }]);
  });

  it.each([
    ['the hold has expired', () => (time = expiry), 'HOLD_EXPIRED'],
    [
      'the event has started',
      () => db.update(events).set({ startsAt: now }).where(eq(events.id, eventId)),
      'EVENT_STARTED',
    ],
  ])('refuses once %s, booking nothing', async (_label, arrange, code) => {
    const id = await hold();
    await arrange();

    const response = await confirm(id).expect(409);

    expect(response.body.error.code).toBe(code);
    expect(await seats()).toEqual({ available: 8, sold: 0, held: 2 });
  });

  it('checks the expiry only once it holds the lock', async () => {
    const id = await hold();

    const response = await whileEventIsLocked(
      pool,
      eventId,
      () => confirm(id),
      // The hold runs out while the request is still waiting its turn.
      async () => {
        time = expiry;
      },
    );

    expect(response.status).toBe(409);
    expect(await db.select().from(bookings)).toEqual([]);
  });
});

describe('POST /api/holds/:id/release', () => {
  it('gives the seats back', async () => {
    const id = await hold(3);

    await release(id).expect(204);

    expect(await seats()).toEqual({ available: 10, sold: 0, held: 0 });
    expect(await holdStatus(id)).toBe('released');
  });
});

describe('a hold', () => {
  it('can be confirmed or released only by its owner', async () => {
    const id = await hold();
    const eve = await insertUser(db, 'eve@example.com');

    await confirm(id, eve).expect(403);
    await release(id, eve).expect(403);

    expect(await seats()).toEqual({ available: 8, sold: 0, held: 2 });
  });

  it.each(['not-a-uuid', '6f1c2b9e-3a0d-4c58-9b7e-1d2f3a4b5c6d'])('is 404 for %s', async (id) => {
    expect((await confirm(id)).body.error.code).toBe('HOLD_NOT_FOUND');
    expect((await release(id)).body.error.code).toBe('HOLD_NOT_FOUND');
  });

  it.each([
    ['confirmed', confirm, { available: 8, sold: 2, held: 0 }],
    ['released', release, { available: 10, sold: 0, held: 0 }],
  ])('is finished once %s', async (_label, finish, expected) => {
    const id = await hold();
    await finish(id);

    for (const again of [confirm, release]) {
      const response = await again(id).expect(409);
      expect(response.body.error.code).toBe('HOLD_NOT_ACTIVE');
    }
    expect(await seats()).toEqual(expected);
  });

  it('is settled exactly once when confirm and release arrive together', async () => {
    const id = await hold();

    const responses = await Promise.all([confirm(id), release(id), confirm(id), release(id)]);

    expect(responses.filter((response) => response.status < 300)).toHaveLength(1);
    const { available, sold } = await seats();
    expect([available, sold]).toEqual((await holdStatus(id)) === 'confirmed' ? [8, 2] : [10, 0]);
  });
});

describe('/book and holds on one event', { timeout: 90_000 }, () => {
  it('never sells or holds more seats than there are', async () => {
    await db.update(events).set({ totalSeats: 5, seatsAvailable: 5 }).where(eq(events.id, eventId));

    // A user can have one hold per event, so every request is someone else's.
    const users = await Promise.all(
      Array.from({ length: 20 }, (_, index) => insertUser(db, `buyer${index}@example.com`)),
    );
    // Alternating, so both kinds are in the queue for the lock together.
    const responses = await Promise.all(
      users.map((user, index) =>
        post(`/events/${eventId}/${index % 2 ? 'book' : 'hold'}`, user).send({ tickets: 1 }),
      ),
    );

    const won = responses.filter((response) => response.status === 201);
    expect(won).toHaveLength(5);
    expect(responses.filter((response) => response.status === 409)).toHaveLength(15);
    const before = await seats();
    expect(before.available).toBe(0);
    expect(before.sold + before.held).toBe(5);

    const holds = responses.flatMap((response, index) =>
      response.body.hold ? [{ id: response.body.hold.id as string, user: users[index]! }] : [],
    );
    const confirmed = await Promise.all(holds.map(({ id, user }) => confirm(id, user)));

    expect(confirmed.map((response) => response.status)).toEqual(holds.map(() => 201));
    expect(await seats()).toEqual({ available: 0, sold: 5, held: 0 });
  });
});
