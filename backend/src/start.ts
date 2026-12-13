import type { AddressInfo } from 'node:net';
import { createApp } from './app.js';
import type { Env } from './config/env.js';
import { createDatabase } from './db/client.js';
import { createBookingRepository } from './modules/bookings/bookings.repository.js';
import { createHoldService } from './modules/bookings/holds.service.js';
import { createNotificationRepository } from './modules/notifications/notifications.repository.js';
import { createPgBossQueue, type QueueSettings } from './queue/pg-boss-queue.js';
import { systemClock } from './shared/clock.js';

/** Starts the job queue, its worker and the HTTP server. `stop` ends all three. */
export async function startApp(env: Env, queueSettings?: QueueSettings) {
  const { db, pool } = createDatabase(env.DATABASE_URL);
  const jobs = createPgBossQueue(env.DATABASE_URL, queueSettings);
  const notifications = createNotificationRepository(db);

  await jobs.start();
  await jobs.work((job) => notifications.save(job));
  const holds = createHoldService(createBookingRepository(db, jobs), systemClock);
  await jobs.workExpiry((holdId) => holds.expire(holdId));

  const app = createApp({ clock: systemClock, db, jwtSecret: env.JWT_SECRET, jobs });
  const server = await new Promise<ReturnType<typeof app.listen>>((resolve, reject) => {
    const listening = app.listen(env.PORT, (error) => (error ? reject(error) : resolve(listening)));
  });

  return {
    port: (server.address() as AddressInfo).port,
    async stop() {
      // Requests finish first: they may still be adding jobs.
      await new Promise((resolve) => server.close(resolve));
      await jobs.stop();
      await pool.end();
    },
  };
}
