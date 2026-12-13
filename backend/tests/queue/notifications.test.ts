import request from 'supertest';
import { afterAll, beforeAll, beforeEach, describe, expect, inject, it, vi } from 'vitest';
import { bookings, events, notifications } from '../../src/db/schema.js';
import { createNotificationRepository } from '../../src/modules/notifications/notifications.repository.js';
import type { BookingJob, JobQueue } from '../../src/queue/job-queue.js';
import { BOOKING_QUEUE, createPgBossQueue } from '../../src/queue/pg-boss-queue.js';
import { startApp } from '../../src/start.js';
import { insertEvent } from '../support/seed-events.js';
import { buildTestApp, testSecret } from '../support/test-app.js';
import { useTestDatabase } from '../support/use-test-database.js';
import { insertUser } from '../support/users.js';

const { db, pool } = useTestDatabase();
const url = inject('testDatabaseUrl');
const fast = { retryDelay: 1, pollingIntervalSeconds: 0.5 };

// pg-boss keeps its own schema, which clearing the app tables does not touch.
const emptyQueue = () => pool.query('delete from pgboss.job where name = $1', [BOOKING_QUEUE]);
const queuedJobs = async () =>
  (
    await pool.query('select data from pgboss.job where name = $1 order by created_on', [
      BOOKING_QUEUE,
    ])
  ).rows.map((row) => row.data);
const stored = () =>
  db
    .select({ bookingId: notifications.bookingId, type: notifications.type })
    .from(notifications);

let ada: Awaited<ReturnType<typeof insertUser>>;
let eventId: string;
beforeEach(async () => {
  ada = await insertUser(db);
  eventId = (await insertEvent(db, { seatsAvailable: 10 })).id;
});

const appWith = (jobs: JobQueue) => buildTestApp({ db, jobs });
const book = (jobs: JobQueue, tickets = 2) =>
  request(appWith(jobs))
    .post(`/api/events/${eventId}/book`)
    .set(ada.headers)
    .send({ tickets });

describe('booking jobs', () => {
  const queue = createPgBossQueue(url, fast);
  beforeAll(() => queue.start());
  beforeEach(emptyQueue);
  afterAll(() => queue.stop());

  it('queues a job holding no personal data when a booking is made', async () => {
    const { body } = await book(queue).expect(201);

    expect(await queuedJobs()).toEqual([
      { bookingId: body.booking.id, type: 'booking_confirmed' },
    ]);
  });

  it('queues a job when a booking is cancelled', async () => {
    const { body } = await book(queue).expect(201);
    await emptyQueue();

    await request(appWith(queue))
      .post(`/api/bookings/${body.booking.id}/cancel`)
      .set(ada.headers)
      .expect(200);

    expect(await queuedJobs()).toEqual([
      { bookingId: body.booking.id, type: 'booking_cancelled' },
    ]);
  });

  it('queues nothing for a refused booking', async () => {
    await book(queue, 11).expect(409);

    expect(await queuedJobs()).toEqual([]);
  });

  it('keeps neither the booking nor the job when the transaction fails', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    // Fails after the job has been written, inside the same transaction.
    const failing: JobQueue = {
      ...queue,
      enqueue: async (tx, job) => {
        await queue.enqueue(tx, job);
        throw new Error('after enqueue');
      },
    };

    await book(failing).expect(500);

    expect(await queuedJobs()).toEqual([]);
    expect(await db.select().from(bookings)).toEqual([]);
    expect((await db.select().from(events))[0]!.seatsAvailable).toBe(10);
    vi.restoreAllMocks();
  });
});

describe('notification worker', () => {
  let queue: JobQueue;
  beforeEach(async () => {
    await emptyQueue().catch(() => {});
    queue = createPgBossQueue(url, fast);
    await queue.start();
  });

  const aBooking = async (): Promise<BookingJob> => {
    const { body } = await book({ ...queue, enqueue: async () => {} }).expect(201);
    return { bookingId: body.booking.id, type: 'booking_confirmed' };
  };
  const send = (job: BookingJob) => db.transaction((tx) => queue.enqueue(tx, job));

  it('stores a notification once, however often the job arrives', async () => {
    const repository = createNotificationRepository(db);
    const job = await aBooking();
    let handled = 0;
    await queue.work(async (received) => {
      await repository.save(received);
      handled += 1;
    });

    await send(job);
    await send(job);

    await vi.waitFor(() => expect(handled).toBe(2), { timeout: 20_000 });
    expect(await stored()).toEqual([job]);
    await queue.stop();
  });

  it('runs a failed job again', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    const job = await aBooking();
    let attempts = 0;
    await queue.work(async () => {
      attempts += 1;
      if (attempts === 1) throw new Error('first attempt fails');
    });

    await send(job);

    await vi.waitFor(() => expect(attempts).toBe(2), { timeout: 20_000 });
    await queue.stop();
    vi.restoreAllMocks();
  });
});

describe('startApp', () => {
  beforeEach(() => emptyQueue().catch(() => {}));

  it('runs the worker with the server and stops both', async () => {
    const app = await startApp(
      { DATABASE_URL: url, JWT_SECRET: testSecret, PORT: 0 },
      fast,
    );
    const api = `http://127.0.0.1:${app.port}/api`;
    const post = async (path: string, body: object, token = '') => {
      const response = await fetch(api + path, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
        body: JSON.stringify(body),
      });
      return (await response.json()) as { token: string; booking: { id: string } };
    };
    const future = await insertEvent(db, {
      eventCode: 'FAR',
      startsAt: new Date('2099-01-01T00:00:00Z'),
    });
    const { token } = await post('/auth/register', {
      name: 'Grace',
      email: 'grace@example.com',
      password: 'correct horse',
    });

    const { booking } = await post(`/events/${future.id}/book`, { tickets: 1 }, token);

    await vi.waitFor(
      async () =>
        expect(await stored()).toEqual([{ bookingId: booking.id, type: 'booking_confirmed' }]),
      { timeout: 20_000, interval: 500 },
    );
    await app.stop();
    await expect(fetch(`${api}/health`)).rejects.toThrow();
  });
});
