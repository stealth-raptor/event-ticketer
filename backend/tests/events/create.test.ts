import request from 'supertest';
import { describe, expect, it } from 'vitest';
import { asAdmin, asUser, rockNight } from '../support/events.js';
import { buildTestApp } from '../support/test-app.js';
import { useTestDatabase } from '../support/use-test-database.js';

const { db, pool } = useTestDatabase();
const app = buildTestApp({ db });

const create = (body: object) => request(app).post('/api/events').set(asAdmin).send(body);

describe('POST /api/events', () => {
  it('returns 201 with the event, all seats available', async () => {
    const response = await create(rockNight);

    expect(response.status).toBe(201);
    expect(response.body).toEqual({
      event: { ...rockNight, id: expect.any(String), totalSeats: 100 },
    });
  });

  it('stores the price in cents and the code in uppercase', async () => {
    await create({ ...rockNight, eventCode: ' rock-1 ', price: 19.99 });

    const { rows } = await pool.query('select event_code, price_cents from events');
    expect(rows).toEqual([{ event_code: 'ROCK-1', price_cents: 1999 }]);
  });

  it.each([
    ['anonymous callers', {}, 401],
    ['ordinary users', asUser, 403],
  ])('refuses %s', async (_label, headers, status) => {
    const response = await request(app).post('/api/events').set(headers).send(rockNight);

    expect(response.status).toBe(status);
    const { rowCount } = await pool.query('select 1 from events');
    expect(rowCount).toBe(0);
  });
});

describe('POST /api/events validation', () => {
  const storedEvents = async () => (await pool.query('select 1 from events')).rowCount;

  it.each([
    ['a blank event code', { eventCode: '  ' }, 'eventCode'],
    ['a blank name', { name: ' ' }, 'name'],
    ['a missing venue', { venue: undefined }, 'venue'],
    ['an unknown category', { category: 'opera' }, 'category'],
    ['a date without a time zone', { startsAt: '2026-06-01T19:00:00' }, 'startsAt'],
    ['a date in the past', { startsAt: '2025-12-31T23:00:00Z' }, 'startsAt'],
    ['a date of exactly now', { startsAt: '2026-01-01T12:00:00Z' }, 'startsAt'],
    ['a negative price', { price: -1 }, 'price'],
    ['a price with three decimals', { price: 9.999 }, 'price'],
    ['a price sent as text', { price: '10' }, 'price'],
    ['a price over the cap', { price: 1_000_000.01 }, 'price'],
    ['no seats', { seatsAvailable: 0 }, 'seatsAvailable'],
    ['part of a seat', { seatsAvailable: 1.5 }, 'seatsAvailable'],
    ['more seats than the cap', { seatsAvailable: 100_001 }, 'seatsAvailable'],
  ])('rejects %s with 400', async (_label, overrides, field) => {
    const response = await create({ ...rockNight, ...overrides });

    expect(response.status).toBe(400);
    expect(response.body.error.code).toBe('VALIDATION_ERROR');
    expect(response.body.error.message).toContain(field);
    expect(await storedEvents()).toBe(0);
  });

  it('accepts a free event, and one at both caps', async () => {
    await create({ ...rockNight, price: 0 }).expect(201);
    const big = { ...rockNight, eventCode: 'BIG', price: 1_000_000, seatsAvailable: 100_000 };

    const response = await create(big).expect(201);

    expect(response.body.event).toMatchObject({ price: 1_000_000, totalSeats: 100_000 });
  });

  // The total always starts equal to what is available.
  it('does not let the caller set totalSeats separately', async () => {
    const response = await create({ ...rockNight, totalSeats: 5 }).expect(201);

    expect(response.body.event).toMatchObject({ totalSeats: 100, seatsAvailable: 100 });
  });

  it('returns 409 for a taken event code in any letter case', async () => {
    await create(rockNight).expect(201);

    const response = await create({ ...rockNight, eventCode: 'rock-1' });

    expect(response.status).toBe(409);
    expect(response.body).toEqual({
      error: { code: 'EVENT_CODE_TAKEN', message: 'An event with this code already exists' },
    });
    expect(await storedEvents()).toBe(1);
  });
});
