import request from 'supertest';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { asAdmin, asUser, rockNight } from './support/events.js';
import { buildTestApp } from './support/test-app.js';

// The database here cannot be reached, so a 400 also shows that the input was
// refused before any query. Postgres itself rejects several of these values.
const app = buildTestApp();

const ada = { name: 'Ada', email: 'ada@example.com', password: 'correct horse' };
const register = (overrides: object) =>
  request(app)
    .post('/api/auth/register')
    .send({ ...ada, ...overrides });
const create = (overrides: object) =>
  request(app)
    .post('/api/events')
    .set(asAdmin)
    .send({ ...rockNight, ...overrides });
const search = (query: string) => request(app).get(`/api/events/search?${query}`).set(asUser);

describe('input the database cannot hold', () => {
  beforeEach(() => vi.spyOn(console, 'error').mockImplementation(() => {}));
  afterEach(() => vi.restoreAllMocks());

  it.each([
    ['a NUL in a user name', () => register({ name: 'a\u0000b' }), 'name'],
    ['a name over 200 characters', () => register({ name: 'a'.repeat(201) }), 'name'],
    ['an email over 254 characters', () => register({ email: `${'a'.repeat(5000)}@example.com` }), 'email'],
    ['a NUL in an event code', () => create({ eventCode: 'a\u0000b' }), 'eventCode'],
    ['a NUL in an event name', () => create({ name: 'a\u0000b' }), 'name'],
    ['a NUL in a venue', () => create({ venue: 'a\u0000b' }), 'venue'],
    ['a start after the year 9999', () => create({ startsAt: '9999-12-31T23:59:59-01:00' }), 'startsAt'],
    ['a NUL in a name filter', () => search('name=%00'), 'name'],
    ['a NUL in a venue filter', () => search('venue=%00'), 'venue'],
    ['the year 0000 in a filter', () => search('from=0000-01-01T00:00:00Z'), 'from'],
  ])('rejects %s with 400', async (_label, send, field) => {
    const response = await send();

    expect(response.status).toBe(400);
    expect(response.body.error.code).toBe('VALIDATION_ERROR');
    expect(response.body.error.message).toContain(field);
  });

  it.each([
    ['a malformed escape in the path', () => request(app).post('/api/bookings/%E0%A4%A/cancel')],
    [
      'a body that is not really gzip',
      () =>
        request(app)
          .post('/api/auth/login')
          .set('Content-Type', 'application/json')
          .set('Content-Encoding', 'gzip')
          .send('{}'),
    ],
  ])('answers %s with 400, not as a server fault', async (_label, send) => {
    const response = await send();

    expect(response.status).toBe(400);
    expect(response.body).toEqual({
      error: { code: 'BAD_REQUEST', message: 'The request could not be read' },
    });
    expect(console.error).not.toHaveBeenCalled();
  });
});
