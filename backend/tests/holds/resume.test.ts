import request from 'supertest';
import { beforeEach, describe, expect, it } from 'vitest';
import { noQueue } from '../support/no-queue.js';
import { insertEvent } from '../support/seed-events.js';
import { expectSeatsToAddUp } from '../support/seats.js';
import { buildTestApp, now } from '../support/test-app.js';
import { useTestDatabase } from '../support/use-test-database.js';
import { insertUser } from '../support/users.js';

const { db } = useTestDatabase();

let time = now;
let expiries = 0;
const app = buildTestApp({
  db,
  clock: { now: () => time },
  jobs: {
    ...noQueue,
    enqueueExpiry: async () => {
      expiries += 1;
    },
  },
});

let ada: Awaited<ReturnType<typeof insertUser>>;
let eventId: string;
beforeEach(async () => {
  time = now;
  expiries = 0;
  ada = await insertUser(db);
  eventId = (await insertEvent(db, { totalSeats: 10, seatsAvailable: 10 })).id;
});

const hold = (tickets = 2, user = ada) =>
  request(app).post(`/api/events/${eventId}/hold`).set(user.headers).send({ tickets });
const mine = (user = ada) => request(app).get('/api/holds/me').set(user.headers);
const seats = () => expectSeatsToAddUp(db, eventId);
const minutesOn = (minutes: number) => (time = new Date(now.getTime() + minutes * 60_000));

describe('one active hold per user and event', () => {
  it('returns the hold already there, with the time it has left', async () => {
    const first = await hold(2).expect(201);
    minutesOn(1);

    // Even with another ticket count: that one is changed by releasing first.
    const again = await hold(5).expect(200);

    expect(again.body.hold).toEqual({ ...first.body.hold, expiresInSeconds: 240 });
    expect(await seats()).toMatchObject({ held: 2 });
    expect(expiries).toBe(1);
  });

  it('makes only one when the same user asks several times at once', async () => {
    const responses = await Promise.all(Array.from({ length: 5 }, () => hold()));

    expect(responses.map((response) => response.status).sort()).toEqual([200, 200, 200, 200, 201]);
    expect(new Set(responses.map((response) => response.body.hold.id)).size).toBe(1);
    expect(await seats()).toMatchObject({ held: 2 });
  });

  it('allows a new one once the first has expired', async () => {
    const first = await hold().expect(201);
    minutesOn(5);

    const second = await hold().expect(201);

    expect(second.body.hold.id).not.toBe(first.body.hold.id);
  });
});

describe('GET /api/holds/me', () => {
  it('lists the caller’s live holds only', async () => {
    const eve = await insertUser(db, 'eve@example.com');
    const { body } = await hold().expect(201);
    await hold(1, eve).expect(201);

    const response = await mine().expect(200);

    expect(response.body).toEqual({ holds: [body.hold] });
  });

  it('leaves out released and expired holds', async () => {
    const { body } = await hold().expect(201);
    await request(app).post(`/api/holds/${body.hold.id}/release`).set(ada.headers).expect(204);
    expect((await mine()).body).toEqual({ holds: [] });

    await hold().expect(201);
    minutesOn(5);

    expect((await mine()).body).toEqual({ holds: [] });
  });

  it('needs a signed-in user', async () => {
    await request(app).get('/api/holds/me').expect(401);
  });
});
