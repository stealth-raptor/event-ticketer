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
      event: { ...rockNight, id: expect.any(String), seatsAvailable: 100 },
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
