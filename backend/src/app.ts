import express, { type Express } from 'express';
import type { Database } from './db/client.js';
import { createUserRepository } from './modules/auth/auth.repository.js';
import { createAuthRouter } from './modules/auth/auth.routes.js';
import { createAuthService } from './modules/auth/auth.service.js';
import { createTokenService } from './modules/auth/token.js';
import { createEventRepository } from './modules/events/events.repository.js';
import { createEventRouter } from './modules/events/events.routes.js';
import { createEventService } from './modules/events/events.service.js';
import type { Clock } from './shared/clock.js';
import { errorHandler, notFoundHandler } from './shared/errors.js';

export interface AppDependencies {
  clock: Clock;
  db: Database;
  jwtSecret: string;
}

/** Builds the HTTP application from its dependencies, without listening. */
export function createApp({ clock, db, jwtSecret }: AppDependencies): Express {
  const app = express();
  const tokens = createTokenService(jwtSecret, clock);
  const auth = createAuthService(createUserRepository(db), tokens);
  const events = createEventService(createEventRepository(db), clock);

  app.use(express.json());

  app.get('/api/health', (_req, res) => {
    res.json({ status: 'ok' });
  });
  app.use('/api/auth', createAuthRouter(auth));
  app.use('/api/events', createEventRouter(events, tokens));

  app.use(notFoundHandler);
  app.use(errorHandler);

  return app;
}
