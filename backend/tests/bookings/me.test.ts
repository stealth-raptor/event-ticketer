import request from 'supertest';
import { describe, expect, it } from 'vitest';
import { insertBooking } from '../support/seed-bookings.js';
import { insertEvent } from '../support/seed-events.js';
import { buildTestApp } from '../support/test-app.js';
import { useTestDatabase } from '../support/use-test-database.js';
import { insertUser } from '../support/users.js';

const { db } = useTestDatabase();
const app = buildTestApp({ db });

const mine = (headers: { Authorization: string }) =>
  request(app).get('/api/bookings/me').set(headers);

describe('GET /api/bookings/me', () => {
  it('returns the booking with its event details', async () => {
    const ada = await insertUser(db);
    const event = await insertEvent(db);
    const booking = await insertBooking(db, {
      userId: ada.id,
      eventId: event.id,
      tickets: 2,
      totalPriceCents: 9998,
      bookedAt: new Date('2025-12-01T10:00:00Z'),
    });

    const response = await mine(ada.headers);

    expect(response.status).toBe(200);
    expect(response.body).toEqual({
      bookings: [
        {
          id: booking.id,
          eventId: event.id,
          tickets: 2,
          unitPrice: 49.99,
          totalPrice: 99.98,
          status: 'confirmed',
          bookedAt: '2025-12-01T10:00:00.000Z',
          cancelledAt: null,
          event: {
            id: event.id,
            eventCode: 'ROCK-1',
            name: 'Rock Night',
            venue: 'Town Hall',
            category: 'concert',
            startsAt: '2026-06-01T19:00:00.000Z',
          },
        },
      ],
    });
  });

  it("lists only the caller's bookings, newest first, cancelled and past included", async () => {
    const ada = await insertUser(db);
    const bob = await insertUser(db, 'bob@example.com');
    const { id: eventId } = await insertEvent(db, { startsAt: new Date('2025-01-01T00:00:00Z') });
    const add = (userId: string, day: string, status: 'confirmed' | 'cancelled' = 'confirmed') =>
      insertBooking(db, { userId, eventId, status, bookedAt: new Date(`${day}T00:00:00Z`) });
    const older = await add(ada.id, '2025-10-01');
    const newer = await add(ada.id, '2025-12-01', 'cancelled');
    const middle = await add(ada.id, '2025-11-01');
    await add(bob.id, '2025-11-15');

    const response = await mine(ada.headers);

    expect(response.body.bookings.map((booking: { id: string }) => booking.id)).toEqual([
      newer.id,
      middle.id,
      older.id,
    ]);
  });

  it('returns an empty list to a user with no bookings, even an admin', async () => {
    const ada = await insertUser(db);
    const admin = await insertUser(db, 'admin@example.com', 'admin');
    const { id: eventId } = await insertEvent(db);
    await insertBooking(db, { userId: ada.id, eventId });

    const response = await mine(admin.headers).expect(200);

    expect(response.body).toEqual({ bookings: [] });
  });

  it('answers 401 without a token', async () => {
    await request(app).get('/api/bookings/me').expect(401);
  });
});
