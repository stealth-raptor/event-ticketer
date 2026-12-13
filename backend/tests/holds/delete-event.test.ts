import { eq } from 'drizzle-orm';
import request from 'supertest';
import { beforeEach, describe, expect, it } from 'vitest';
import { events, seatHolds } from '../../src/db/schema.js';
import { asAdmin } from '../support/events.js';
import { whileEventIsLocked } from '../support/locks.js';
import { insertEvent } from '../support/seed-events.js';
import { buildTestApp, now } from '../support/test-app.js';
import { useTestDatabase } from '../support/use-test-database.js';
import { insertUser } from '../support/users.js';

const { db, pool } = useTestDatabase();
let time = now;
const app = buildTestApp({ db, clock: { now: () => time } });

let ada: Awaited<ReturnType<typeof insertUser>>;
let eventId: string;
beforeEach(async () => {
  time = now;
  ada = await insertUser(db);
  eventId = (await insertEvent(db)).id;
});

const hold = () =>
  request(app).post(`/api/events/${eventId}/hold`).set(ada.headers).send({ tickets: 2 });
const remove = () => request(app).delete(`/api/events/${eventId}`).set(asAdmin);
const stored = () => db.select().from(events).where(eq(events.id, eventId));

describe('DELETE /api/events/:id with holds', () => {
  it('is refused while someone holds seats', async () => {
    await hold().expect(201);

    const response = await remove().expect(409);

    expect(response.body.error.code).toBe('EVENT_HAS_HOLDS');
    expect(await stored()).toHaveLength(1);
    expect(await db.select().from(seatHolds)).toHaveLength(1);
  });

  it('is allowed once the hold has been released', async () => {
    const { body } = await hold().expect(201);
    await request(app).post(`/api/holds/${body.hold.id}/release`).set(ada.headers).expect(204);

    await remove().expect(204);

    expect(await db.select().from(seatHolds)).toEqual([]);
  });

  it('is allowed once the hold has run out, even before the job sees it', async () => {
    await hold().expect(201);
    time = new Date(now.getTime() + 300_000);

    await remove().expect(204);
  });

  it('looks for holds only after locking the event', async () => {
    const response = await whileEventIsLocked(
      pool,
      eventId,
      () => remove(),
      // A hold is made while the delete is still waiting its turn.
      (holder) =>
        holder.query(
          `insert into seat_holds (user_id, event_id, tickets, unit_price_cents, expires_at)
           values ($1, $2, 1, 100, $3)`,
          [ada.id, eventId, new Date(now.getTime() + 300_000)],
        ),
    );

    expect(response.status).toBe(409);
    expect(response.body.error.code).toBe('EVENT_HAS_HOLDS');
  });
});
