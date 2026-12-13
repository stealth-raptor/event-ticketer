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
