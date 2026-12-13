import { eq } from 'drizzle-orm';
import request from 'supertest';
import { beforeEach, describe, expect, inject, it, vi } from 'vitest';
import { events, seatHolds } from '../../src/db/schema.js';
import { createBookingRepository } from '../../src/modules/bookings/bookings.repository.js';
import { createHoldService } from '../../src/modules/bookings/holds.service.js';
import { startApp } from '../../src/start.js';
import { HOLD_QUEUE } from '../../src/queue/pg-boss-queue.js';
import { whileEventIsLocked } from '../support/locks.js';
import { noQueue } from '../support/no-queue.js';
import { insertEvent } from '../support/seed-events.js';
import { expectSeatsToAddUp } from '../support/seats.js';
import { buildTestApp, now, testSecret } from '../support/test-app.js';
import { useTestDatabase } from '../support/use-test-database.js';
import { insertUser } from '../support/users.js';

const { db, pool } = useTestDatabase();
const expiry = new Date(now.getTime() + 300_000);

let requeued: [holdId: string, delaySeconds: number][] = [];
const jobs = {
  ...noQueue,
  enqueueExpiry: async (_tx: unknown, holdId: string, delaySeconds: number) => {
    requeued.push([holdId, delaySeconds]);
  },
};
const app = buildTestApp({ db, jobs });
// The expiry job, on a clock of its own so it can race the requests.
let jobTime = expiry;
const worker = createHoldService(createBookingRepository(db, jobs), { now: () => jobTime });

let ada: Awaited<ReturnType<typeof insertUser>>;
let eventId: string;
beforeEach(async () => {
  jobTime = expiry;
  ada = await insertUser(db);
  eventId = (await insertEvent(db, { totalSeats: 10, seatsAvailable: 10 })).id;
});

const post = (path: string, user = ada) => request(app).post(`/api${path}`).set(user.headers);
const hold = async (tickets = 2, user = ada): Promise<string> => {
  const response = await post(`/events/${eventId}/hold`, user).send({ tickets }).expect(201);
  requeued = [];
  return response.body.hold.id;
};
const seats = () => expectSeatsToAddUp(db, eventId);
const holdStatus = async (id: string) =>
  (await db.select().from(seatHolds).where(eq(seatHolds.id, id)))[0]!.status;

describe('expiring a hold', () => {
  it('gives the seats back once, however often the job runs', async () => {
    const id = await hold(3);

    await Promise.all([worker.expire(id), worker.expire(id), worker.expire(id)]);
    await worker.expire(id);

    expect(await seats()).toEqual({ available: 10, sold: 0, held: 0 });
    expect(await holdStatus(id)).toBe('expired');
    const late = await post(`/holds/${id}/confirm`).expect(409);
    expect(late.body.error.code).toBe('HOLD_EXPIRED');
  });

  it('comes back later if it runs before the hold is due', async () => {
    const id = await hold();
    jobTime = new Date(expiry.getTime() - 4000);

    await worker.expire(id);

    expect(await holdStatus(id)).toBe('active');
    expect(requeued).toEqual([[id, 4]]);
  });

  it.each(['confirm', 'release'])('leaves a hold alone after %s', async (action) => {
    const id = await hold();
    await post(`/holds/${id}/${action}`);
    const before = await seats();

    await worker.expire(id);

    expect(await seats()).toEqual(before);
  });

  it('reads the status only once the event is locked', async () => {
    const id = await hold();

    await whileEventIsLocked(
      pool,
      eventId,
      () => worker.expire(id),
      // Released by someone else while the job was waiting its turn.
      async (holder) => {
        await holder.query("update seat_holds set status = 'released' where id = $1", [id]);
        await holder.query('update events set seats_available = 10 where id = $1', [eventId]);
      },
    );

    expect(await seats()).toEqual({ available: 10, sold: 0, held: 0 });
    expect(await holdStatus(id)).toBe('released');
  });

  it('ignores a hold that no longer exists', async () => {
    await expect(worker.expire('6f1c2b9e-3a0d-4c58-9b7e-1d2f3a4b5c6d')).resolves.toBeUndefined();
  });
});

describe('seats under concurrency', { timeout: 120_000 }, () => {
  it('always add up when book, hold, confirm, release, expire and cancel race', async () => {
    await db.update(events).set({ totalSeats: 20, seatsAvailable: 20 }).where(eq(events.id, eventId));
    const users = await Promise.all(
      Array.from({ length: 16 }, (_, index) => insertUser(db, `buyer${index}@example.com`)),
    );
    const holders = users.slice(0, 10);
    const bookers = users.slice(10);

    const [ids, booked] = await Promise.all([
      Promise.all(holders.map((user) => hold(1, user))),
      Promise.all(
        bookers.map((user) => post(`/events/${eventId}/book`, user).send({ tickets: 1 })),
      ),
    ]);
    expect(await seats()).toEqual({ available: 4, sold: 6, held: 10 });

    // Every hold is confirmed, released and expired at once, while others cancel
    // their bookings and try for the seats left over.
    const settled = await Promise.all([
      ...ids.flatMap((id, index) => [
        post(`/holds/${id}/confirm`, holders[index]!).then((r) => r.status),
        post(`/holds/${id}/release`, holders[index]!).then((r) => r.status),
        worker.expire(id).then(() => 0),
      ]),
      ...booked.map((response, index) =>
        post(`/bookings/${response.body.booking.id}/cancel`, bookers[index]!).then((r) => r.status),
      ),
      ...bookers.map((user) =>
        post(`/events/${eventId}/hold`, user)
          .send({ tickets: 1 })
          .then((r) => r.status),
      ),
    ]);

    expect(settled.filter((status) => status >= 500)).toEqual([]);
    const statuses = await Promise.all(ids.map(holdStatus));
    expect(statuses).not.toContain('active');
    const confirmed = statuses.filter((status) => status === 'confirmed').length;
    const after = await seats();
    expect(after.sold).toBe(confirmed);
  });
});

describe('the server', () => {
  it('runs the expiry worker', { timeout: 60_000 }, async () => {
    await pool.query('delete from pgboss.job where name = $1', [HOLD_QUEUE]).catch(() => {});
    const running = await startApp(
      { DATABASE_URL: inject('testDatabaseUrl'), JWT_SECRET: testSecret, PORT: 0 },
      { retryDelay: 1, pollingIntervalSeconds: 0.5 },
    );
    const post = async (path: string, body: object, token = '') => {
      const response = await fetch(`http://127.0.0.1:${running.port}/api${path}`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
        body: JSON.stringify(body),
      });
      return (await response.json()) as { token: string; hold: { id: string } };
    };
    const { token } = await post('/auth/register', {
      name: 'Grace',
      email: 'grace@example.com',
      password: 'correct horse',
    });
    await db
      .update(events)
      .set({ startsAt: new Date('2099-01-01T00:00:00Z') })
      .where(eq(events.id, eventId));
    const { hold: made } = await post(`/events/${eventId}/hold`, { tickets: 2 }, token);

    // Rather than wait five minutes, make the hold and its job due now.
    await db.update(seatHolds).set({ expiresAt: new Date() }).where(eq(seatHolds.id, made.id));
    await pool.query('update pgboss.job set start_after = now() where name = $1', [HOLD_QUEUE]);

    await vi.waitFor(async () => expect(await holdStatus(made.id)).toBe('expired'), {
      timeout: 30_000,
      interval: 500,
    });
    expect(await seats()).toEqual({ available: 10, sold: 0, held: 0 });
    await running.stop();
  });
});
