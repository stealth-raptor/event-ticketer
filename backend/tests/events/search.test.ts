import request from 'supertest';
import { beforeEach, describe, expect, it } from 'vitest';
import { asUser } from '../support/events.js';
import { insertEvent } from '../support/seed-events.js';
import { buildTestApp } from '../support/test-app.js';
import { useTestDatabase } from '../support/use-test-database.js';

const { db } = useTestDatabase();
const app = buildTestApp({ db });

const search = (query: Record<string, string | string[]> = {}) =>
  request(app).get('/api/events/search').query(query).set(asUser);

async function codes(query: Record<string, string>): Promise<string[]> {
  const response = await search(query).expect(200);
  return response.body.events.map((event: { eventCode: string }) => event.eventCode);
}

describe('GET /api/events/search by text and category', () => {
  beforeEach(async () => {
    await insertEvent(db, { eventCode: 'ROCK', startsAt: new Date('2026-03-01T00:00:00Z') });
    await insertEvent(db, {
      eventCode: 'JAZZ',
      name: 'Jazz Night',
      venue: 'River Club',
      startsAt: new Date('2026-04-01T00:00:00Z'),
    });
    await insertEvent(db, {
      eventCode: 'EXPO',
      name: 'Rock Expo',
      category: 'conference',
      startsAt: new Date('2026-05-01T00:00:00Z'),
    });
    await insertEvent(db, { eventCode: 'OLD', startsAt: new Date('2025-03-01T00:00:00Z') });
  });

  it('returns every upcoming event when there are no filters', async () => {
    expect(await codes({})).toEqual(['ROCK', 'JAZZ', 'EXPO']);
  });

  it.each([
    [{ name: 'rOcK' }, ['ROCK', 'EXPO']],
    [{ venue: 'river' }, ['JAZZ']],
    [{ category: 'conference' }, ['EXPO']],
    [{ name: 'night', venue: 'town' }, ['ROCK']],
    [{ name: 'rock', category: 'concert' }, ['ROCK']],
    [{ name: 'jazz', category: 'conference' }, []],
  ])('matches %o', async (query, expected) => {
    expect(await codes(query)).toEqual(expected);
  });

  // HTML forms send empty fields; they mean "no filter".
  it('ignores empty filters', async () => {
    expect(await codes({ name: '', venue: '', category: '' })).toEqual(['ROCK', 'JAZZ', 'EXPO']);
  });

  it.each([
    ['%', 'PCT'],
    ['_', 'UNDER'],
    ['\\', 'SLASH'],
  ])('treats %s in a filter as an ordinary character', async (character, code) => {
    await insertEvent(db, {
      eventCode: code,
      name: `Odd ${character} name`,
      venue: `Odd ${character} venue`,
    });

    expect(await codes({ name: character })).toEqual([code]);
    expect(await codes({ venue: character })).toEqual([code]);
  });

  it.each([{ category: 'opera' }, { name: ['a', 'b'] }])('rejects %o with 400', async (query) => {
    const response = await search(query);

    expect(response.status).toBe(400);
    expect(response.body.error.code).toBe('VALIDATION_ERROR');
  });

  it('answers 401 without a token', async () => {
    await request(app).get('/api/events/search').expect(401);
  });
});

describe('GET /api/events/search by date and price', () => {
  beforeEach(async () => {
    const add = (eventCode: string, startsAt: string, priceCents: number) =>
      insertEvent(db, { eventCode, startsAt: new Date(startsAt), priceCents });
    await add('OLD', '2025-03-01T00:00:00Z', 1000);
    await add('NOW', '2026-01-01T12:00:00Z', 1000);
    await add('MAR', '2026-03-01T00:00:00Z', 1999);
    await add('APR', '2026-04-01T00:00:00Z', 2000);
    await add('MAY', '2026-05-01T00:00:00Z', 2001);
  });

  it.each([
    [{ from: '2026-04-01T00:00:00Z' }, ['APR', 'MAY']],
    [{ to: '2026-04-01T00:00:00Z' }, ['MAR', 'APR']],
    [{ from: '2026-04-01T00:00:00Z', to: '2026-04-01T00:00:00Z' }, ['APR']],
    [{ from: '2026-04-01T05:30:00+05:30' }, ['APR', 'MAY']],
    [{ minPrice: '20' }, ['APR', 'MAY']],
    [{ maxPrice: '20.00' }, ['MAR', 'APR']],
    [{ minPrice: '19.99', maxPrice: '19.99' }, ['MAR']],
    [{ from: '2026-04-01T00:00:00Z', maxPrice: '20' }, ['APR']],
  ])('includes both ends of %o', async (query, expected) => {
    expect(await codes(query)).toEqual(expected);
  });

  it('shows past events only for an explicit past "from"', async () => {
    expect(await codes({})).toEqual(['MAR', 'APR', 'MAY']);
    expect(await codes({ from: '2025-01-01T00:00:00Z' })).toEqual([
      'OLD',
      'NOW',
      'MAR',
      'APR',
      'MAY',
    ]);
  });

  it('finds nothing, without an error, when only "to" is given and it is past', async () => {
    expect(await codes({ to: '2025-06-01T00:00:00Z' })).toEqual([]);
  });

  // A price too large for the column must not reach the database as is.
  it('accepts a price filter above any possible price', async () => {
    expect(await codes({ maxPrice: '99999999999' })).toEqual(['MAR', 'APR', 'MAY']);
    expect(await codes({ minPrice: '99999999999' })).toEqual([]);
  });

  it.each([
    [{ from: '2026-05-01T00:00:00Z', to: '2026-04-01T00:00:00Z' }, 'from'],
    [{ minPrice: '30', maxPrice: '20' }, 'minPrice'],
    [{ from: '2026-04-01' }, 'from'],
    [{ to: 'tomorrow' }, 'to'],
    [{ minPrice: '-1' }, 'minPrice'],
    [{ maxPrice: 'free' }, 'maxPrice'],
    [{ maxPrice: '9.999' }, 'maxPrice'],
  ])('rejects %o with 400', async (query, field) => {
    const response = await search(query);

    expect(response.status).toBe(400);
    expect(response.body.error.code).toBe('VALIDATION_ERROR');
    expect(response.body.error.message).toContain(field);
  });
});
