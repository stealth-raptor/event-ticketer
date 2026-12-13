import { eq } from 'drizzle-orm';
import request from 'supertest';
import { describe, expect, it } from 'vitest';
import { events } from '../../src/db/schema.js';
import { asAdmin, asUser } from '../support/events.js';
import { insertEvent } from '../support/seed-events.js';
import { buildTestApp, now } from '../support/test-app.js';
import { useTestDatabase } from '../support/use-test-database.js';

const { db } = useTestDatabase();
const app = buildTestApp({ db });

const addSeats = (id: string, body: object) =>
  request(app).post(`/api/events/${id}/add-seats`).set(asAdmin).send(body);
const stored = async (id: string) =>
  (await db.select().from(events).where(eq(events.id, id)))[0]!;

describe('POST /api/events/:id/add-seats', () => {
  it('adds to the total and to the available seats', async () => {
    const { id } = await insertEvent(db, { totalSeats: 100, seatsAvailable: 60 });

    const response = await addSeats(id, { seats: 50 });

    expect(response.status).toBe(200);
    expect(response.body.event).toMatchObject({ id, totalSeats: 150, seatsAvailable: 110 });
    expect(await stored(id)).toMatchObject({ totalSeats: 150, seatsAvailable: 110 });
  });

  it('loses no seats when requests arrive together', async () => {
    const { id } = await insertEvent(db, { totalSeats: 100, seatsAvailable: 60 });

    const responses = await Promise.all(
      Array.from({ length: 10 }, () => addSeats(id, { seats: 5 })),
    );

    expect(responses.map((response) => response.status)).toEqual(Array(10).fill(200));
    expect(await stored(id)).toMatchObject({ totalSeats: 150, seatsAvailable: 110 });
  });

  it.each([{}, { seats: 0 }, { seats: -5 }, { seats: 1.5 }, { seats: '5' }, { seats: 100_001 }])(
    'rejects %o with 400',
    async (body) => {
      const { id } = await insertEvent(db);

      const response = await addSeats(id, body);

      expect(response.status).toBe(400);
      expect(response.body.error.message).toContain('seats');
      expect((await stored(id)).totalSeats).toBe(100);
    },
  );

  it('allows the total to reach the cap but not to pass it', async () => {
    const { id } = await insertEvent(db, { totalSeats: 99_990, seatsAvailable: 0 });

    const over = await addSeats(id, { seats: 11 });
    expect(over.status).toBe(400);
    expect(over.body.error).toEqual({
      code: 'VALIDATION_ERROR',
      message: 'seats would take the event over 100000 seats',
    });
    expect((await stored(id)).totalSeats).toBe(99_990);

    await addSeats(id, { seats: 10 }).expect(200);
  });

  it('refuses an event that has started', async () => {
    const { id } = await insertEvent(db, { startsAt: now });

    const response = await addSeats(id, { seats: 5 });

    expect(response.status).toBe(409);
    expect(response.body.error.code).toBe('EVENT_STARTED');
    expect((await stored(id)).totalSeats).toBe(100);
  });

  it.each(['not-a-uuid', '00000000-0000-4000-8000-000000000000'])(
    'answers 404 for the id %s',
    async (id) => {
      const response = await addSeats(id, { seats: 5 });

      expect(response.status).toBe(404);
      expect(response.body.error.code).toBe('EVENT_NOT_FOUND');
    },
  );

  it.each([
    ['anonymous callers', {}, 401],
    ['ordinary users', asUser, 403],
  ])('refuses %s', async (_label, headers, status) => {
    const { id } = await insertEvent(db);

    const response = await request(app)
      .post(`/api/events/${id}/add-seats`)
      .set(headers)
      .send({ seats: 5 });

    expect(response.status).toBe(status);
    expect((await stored(id)).totalSeats).toBe(100);
  });
});
