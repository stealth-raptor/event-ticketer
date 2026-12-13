import { eq } from 'drizzle-orm';
import request from 'supertest';
import { describe, expect, it } from 'vitest';
import { events } from '../../src/db/schema.js';
import { asAdmin, asUser, rockNight } from '../support/events.js';
import { insertEvent } from '../support/seed-events.js';
import { buildTestApp, now } from '../support/test-app.js';
import { useTestDatabase } from '../support/use-test-database.js';

const { db } = useTestDatabase();
const app = buildTestApp({ db });

const { seatsAvailable: _seats, ...details } = rockNight;
/** A full replacement: every editable field differs from the seeded event. */
const replacement = {
  ...details,
  eventCode: 'JAZZ-2',
  name: 'Jazz Night',
  venue: 'River Club',
  category: 'other',
  startsAt: '2026-07-01T18:00:00.000Z',
  price: 10,
};

const update = (id: string, body: object) =>
  request(app).put(`/api/events/${id}`).set(asAdmin).send(body);
const stored = async (id: string) =>
  (await db.select().from(events).where(eq(events.id, id)))[0]!;

describe('PUT /api/events/:id', () => {
  it('replaces the details and leaves the seats alone', async () => {
    const { id } = await insertEvent(db, { totalSeats: 100, seatsAvailable: 60 });

    const response = await update(id, { ...replacement, eventCode: 'jazz-2' });

    expect(response.status).toBe(200);
    expect(response.body).toEqual({
      event: { ...replacement, id, totalSeats: 100, seatsAvailable: 60 },
    });
    expect(await stored(id)).toMatchObject({ priceCents: 1000, updatedAt: now });
  });

  it.each(['not-a-uuid', '00000000-0000-4000-8000-000000000000'])(
    'answers 404 for the id %s',
    async (id) => {
      const response = await update(id, replacement);

      expect(response.status).toBe(404);
      expect(response.body).toEqual({
        error: { code: 'EVENT_NOT_FOUND', message: 'Event not found' },
      });
    },
  );

  it.each([
    ['anonymous callers', {}, 401],
    ['ordinary users', asUser, 403],
  ])('refuses %s', async (_label, headers, status) => {
    const { id } = await insertEvent(db);

    const response = await request(app).put(`/api/events/${id}`).set(headers).send(replacement);

    expect(response.status).toBe(status);
    expect((await stored(id)).name).toBe('Rock Night');
  });
});

describe('PUT /api/events/:id rules', () => {
  // A form loaded earlier would otherwise undo bookings made since.
  it.each([{ totalSeats: 100 }, { seatsAvailable: 100 }])(
    'rejects %o with 400 and changes nothing',
    async (seats) => {
      const { id } = await insertEvent(db, { seatsAvailable: 60 });

      const response = await update(id, { ...replacement, ...seats });

      expect(response.status).toBe(400);
      expect(response.body.error.code).toBe('VALIDATION_ERROR');
      expect(response.body.error.message).toContain(Object.keys(seats)[0]);
      expect(await stored(id)).toMatchObject({ name: 'Rock Night', seatsAvailable: 60 });
    },
  );

  it.each([
    ['a missing field', { venue: undefined }, 'venue'],
    ['a price over the cap', { price: 1_000_000.01 }, 'price'],
    ['a new date in the past', { startsAt: '2025-12-31T00:00:00Z' }, 'startsAt'],
  ])('rejects %s with 400', async (_label, overrides, field) => {
    const { id } = await insertEvent(db);

    const response = await update(id, { ...replacement, ...overrides });

    expect(response.status).toBe(400);
    expect(response.body.error.message).toContain(field);
    expect((await stored(id)).name).toBe('Rock Night');
  });

  it('refuses to edit an event that has started', async () => {
    const { id } = await insertEvent(db, { startsAt: now });

    const response = await update(id, replacement);

    expect(response.status).toBe(409);
    expect(response.body).toEqual({
      error: { code: 'EVENT_STARTED', message: 'This event has already started' },
    });
    expect((await stored(id)).startsAt).toEqual(now);
  });

  it('returns 409 for another event\'s code, but not for its own', async () => {
    await insertEvent(db, { eventCode: 'TAKEN' });
    const { id } = await insertEvent(db);

    const clash = await update(id, { ...replacement, eventCode: 'taken' });
    expect(clash.status).toBe(409);
    expect(clash.body.error.code).toBe('EVENT_CODE_TAKEN');

    await update(id, { ...replacement, eventCode: 'ROCK-1' }).expect(200);
  });
});
