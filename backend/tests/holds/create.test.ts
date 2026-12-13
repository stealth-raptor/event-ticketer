import { eq } from 'drizzle-orm';
import request from 'supertest';
import { afterAll, beforeAll, beforeEach, describe, expect, inject, it, vi } from 'vitest';
import { events, seatHolds } from '../../src/db/schema.js';
import type { JobQueue } from '../../src/queue/job-queue.js';
import { createPgBossQueue, HOLD_QUEUE } from '../../src/queue/pg-boss-queue.js';
import { whileEventIsLocked } from '../support/locks.js';
import { insertEvent } from '../support/seed-events.js';
import { buildTestApp, now } from '../support/test-app.js';
import { useTestDatabase } from '../support/use-test-database.js';
import { insertUser } from '../support/users.js';

const { db, pool } = useTestDatabase();
const queue = createPgBossQueue(inject('testDatabaseUrl'));

beforeAll(() => queue.start());
afterAll(() => queue.stop());

let ada: Awaited<ReturnType<typeof insertUser>>;
beforeEach(async () => {
  ada = await insertUser(db);
  await pool.query('delete from pgboss.job where name = $1', [HOLD_QUEUE]);
});

const hold = (eventId: string, body: object = { tickets: 2 }, jobs: JobQueue = queue) =>
  request(buildTestApp({ db, jobs }))
    .post(`/api/events/${eventId}/hold`)
    .set(ada.headers)
    .send(body);
const seatsLeft = async (id: string) =>
  (await db.select().from(events).where(eq(events.id, id)))[0]!.seatsAvailable;
const storedHolds = () => db.select().from(seatHolds);
const queuedJobs = async () =>
  (
    await pool.query(
      `select data, round(extract(epoch from start_after - created_on))::int as delay
       from pgboss.job where name = $1`,
      [HOLD_QUEUE],
    )
  ).rows;

describe('POST /api/events/:id/hold', () => {
  it('takes the seats for five minutes at the current price', async () => {
    const { id } = await insertEvent(db, { priceCents: 1999, seatsAvailable: 10 });

    const response = await hold(id, { tickets: 3 }).expect(201);

    expect(response.body).toEqual({
      hold: {
        id: expect.any(String),
        eventId: id,
        tickets: 3,
        unitPrice: 19.99,
        totalPrice: 59.97,
        expiresAt: new Date(now.getTime() + 300_000).toISOString(),
        expiresInSeconds: 300,
      },
    });
    expect(await seatsLeft(id)).toBe(7);
    expect(await storedHolds()).toMatchObject([{ userId: ada.id, status: 'active' }]);
  });

  it('queues the expiry five minutes ahead, naming only the hold', async () => {
    const { id } = await insertEvent(db);

    const { body } = await hold(id).expect(201);

    expect(await queuedJobs()).toEqual([{ data: { holdId: body.hold.id }, delay: 300 }]);
  });

  it('keeps no seats and no job when the transaction fails', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    const { id } = await insertEvent(db, { seatsAvailable: 10 });
    const failing: JobQueue = {
      ...queue,
      enqueueExpiry: async (tx, holdId, delaySeconds) => {
        await queue.enqueueExpiry(tx, holdId, delaySeconds);
        throw new Error('after enqueue');
      },
    };

    await hold(id, { tickets: 2 }, failing).expect(500);

    expect(await storedHolds()).toEqual([]);
    expect(await queuedJobs()).toEqual([]);
    expect(await seatsLeft(id)).toBe(10);
    vi.restoreAllMocks();
  });

  it.each([
    ['more seats than are left', {}, 11, 409, 'INSUFFICIENT_SEATS'],
    ['an event that has started', { startsAt: now }, 1, 409, 'EVENT_STARTED'],
    ['no tickets', {}, 0, 400, 'VALIDATION_ERROR'],
  ])('refuses %s, taking nothing', async (_label, event, tickets, status, code) => {
    const { id } = await insertEvent(db, { seatsAvailable: 10, ...event });

    const response = await hold(id, { tickets });

    expect([response.status, response.body.error.code]).toEqual([status, code]);
    expect(await seatsLeft(id)).toBe(10);
    expect(await storedHolds()).toEqual([]);
  });

  it('needs a signed-in user and an existing event', async () => {
    const missing = '6f1c2b9e-3a0d-4c58-9b7e-1d2f3a4b5c6d';

    await request(buildTestApp({ db })).post(`/api/events/${missing}/hold`).expect(401);
    await hold(missing).expect(404);
  });

  it('counts the seats as they are once the event row is locked', async () => {
    const { id } = await insertEvent(db, { seatsAvailable: 5 });

    const response = await whileEventIsLocked(
      pool,
      id,
      () => hold(id),
      (holder) => holder.query('update events set seats_available = 1 where id = $1', [id]),
    );

    expect(response.status).toBe(409);
    expect(await seatsLeft(id)).toBe(1);
  });
});
