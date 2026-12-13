import request from 'supertest';
import { describe, expect, it } from 'vitest';
import { asUser } from '../support/events.js';
import { insertEvent } from '../support/seed-events.js';
import { buildTestApp } from '../support/test-app.js';
import { useTestDatabase } from '../support/use-test-database.js';

const { db } = useTestDatabase();
const app = buildTestApp({ db });

const list = () => request(app).get('/api/events').set(asUser);

describe('GET /api/events', () => {
  it('lists upcoming events, soonest first', async () => {
    await insertEvent(db, { eventCode: 'LATER', startsAt: new Date('2026-09-01T00:00:00Z') });
    await insertEvent(db, { eventCode: 'SOON', startsAt: new Date('2026-01-01T12:00:01Z') });
    await insertEvent(db, { eventCode: 'NOW', startsAt: new Date('2026-01-01T12:00:00Z') });
    await insertEvent(db, { eventCode: 'PAST', startsAt: new Date('2025-01-01T00:00:00Z') });

    const response = await list();

    expect(response.status).toBe(200);
    const codes = response.body.events.map((event: { eventCode: string }) => event.eventCode);
    expect(codes).toEqual(['SOON', 'LATER']);
  });

  it('shows each event as the API describes it, sold out ones included', async () => {
    const { id } = await insertEvent(db, { seatsAvailable: 0 });

    const response = await list();

    expect(response.body).toEqual({
      events: [
        {
          id,
          eventCode: 'ROCK-1',
          name: 'Rock Night',
          venue: 'Town Hall',
          category: 'concert',
          startsAt: '2026-06-01T19:00:00.000Z',
          price: 49.99,
          totalSeats: 100,
          seatsAvailable: 0,
        },
      ],
    });
  });

  it('answers 401 without a token', async () => {
    await request(app).get('/api/events').expect(401);
  });
});
