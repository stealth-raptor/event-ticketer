import request from 'supertest';
import { describe, expect, it } from 'vitest';
import { bookings, users } from '../../src/db/schema.js';
import { asAdmin, asUser } from '../support/events.js';
import { insertEvent } from '../support/seed-events.js';
import { buildTestApp } from '../support/test-app.js';
import { useTestDatabase } from '../support/use-test-database.js';

const { db, pool } = useTestDatabase();
const app = buildTestApp({ db });

const remove = (id: string) => request(app).delete(`/api/events/${id}`).set(asAdmin);
const count = async (table: 'events' | 'bookings') =>
  (await pool.query(`select 1 from ${table}`)).rowCount;

async function insertBooking(eventId: string, status: 'confirmed' | 'cancelled') {
  const [user] = await db
    .insert(users)
    .values({ name: 'Ada', email: 'ada@example.com', passwordHash: 'not-a-real-hash' })
    .returning();
  await db.insert(bookings).values({
    userId: user!.id,
    eventId,
    tickets: 1,
    unitPriceCents: 4999,
    totalPriceCents: 4999,
    status,
  });
}

describe('DELETE /api/events/:id', () => {
  it('deletes the event and returns 204 with no body', async () => {
    const { id } = await insertEvent(db);

    const response = await remove(id);

    expect(response.status).toBe(204);
    expect(response.text).toBe('');
    expect(await count('events')).toBe(0);
  });

  // A cancelled booking is still a record that must be kept.
  it.each(['confirmed', 'cancelled'] as const)(
    'returns 409 and keeps everything when a %s booking exists',
    async (status) => {
      const { id } = await insertEvent(db);
      await insertBooking(id, status);

      const response = await remove(id);

      expect(response.status).toBe(409);
      expect(response.body).toEqual({
        error: {
          code: 'EVENT_HAS_BOOKINGS',
          message: 'This event has bookings and cannot be deleted',
        },
      });
      expect(await count('events')).toBe(1);
      expect(await count('bookings')).toBe(1);
    },
  );

  it.each(['not-a-uuid', '00000000-0000-4000-8000-000000000000'])(
    'answers 404 for the id %s',
    async (id) => {
      const response = await remove(id);

      expect(response.status).toBe(404);
      expect(response.body.error.code).toBe('EVENT_NOT_FOUND');
    },
  );

  it.each([
    ['anonymous callers', {}, 401],
    ['ordinary users', asUser, 403],
  ])('refuses %s', async (_label, headers, status) => {
    const { id } = await insertEvent(db);

    const response = await request(app).delete(`/api/events/${id}`).set(headers);

    expect(response.status).toBe(status);
    expect(await count('events')).toBe(1);
  });
});
