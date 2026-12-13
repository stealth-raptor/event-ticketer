import express, { type Express } from 'express';
import type { Database } from './db/client.js';
import { createBookingRepository } from './modules/bookings/bookings.repository.js';
import { createBookingRouter } from './modules/bookings/bookings.routes.js';
import { createBookingService } from './modules/bookings/bookings.service.js';
import { createUserRepository } from './modules/auth/auth.repository.js';
import { createAuthRouter } from './modules/auth/auth.routes.js';
import { createAuthService } from './modules/auth/auth.service.js';
import { createTokenService } from './modules/auth/token.js';
import { createEventRepository } from './modules/events/events.repository.js';
import { createEventRouter } from './modules/events/events.routes.js';
import { createEventService } from './modules/events/events.service.js';
import { createHoldService } from './modules/bookings/holds.service.js';
import type { JobQueue } from './queue/job-queue.js';
import type { Clock } from './shared/clock.js';
import { errorHandler, notFoundHandler } from './shared/errors.js';

export interface AppDependencies {
  clock: Clock;
  db: Database;
  jwtSecret: string;
  jobs: JobQueue;
}

/** Builds the HTTP application from its dependencies, without listening. */
export function createApp({ clock, db, jwtSecret, jobs }: AppDependencies): Express {
  const app = express();
  const tokens = createTokenService(jwtSecret, clock);
  const auth = createAuthService(createUserRepository(db), tokens);
  const events = createEventService(createEventRepository(db), clock);
  const bookingRepository = createBookingRepository(db, jobs);
  const bookings = createBookingService(bookingRepository, clock);
  const holds = createHoldService(bookingRepository, clock);

  app.use(express.json());

  app.get('/api/health', (_req, res) => {
    res.json({ status: 'ok' });
  });
  app.use('/api/auth', createAuthRouter(auth));
  app.use('/api/events', createEventRouter(events, tokens));
  app.use('/api', createBookingRouter(bookings, holds, tokens));

  app.use(notFoundHandler);
  app.use(errorHandler);

  return app;
}
