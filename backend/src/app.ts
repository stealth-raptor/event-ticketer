import express, { type Express } from 'express';
import type { Clock } from './shared/clock.js';
import { errorHandler, notFoundHandler } from './shared/errors.js';

export interface AppDependencies {
  clock: Clock;
}

/** Builds the HTTP application from its dependencies, without listening. */
export function createApp(_deps: AppDependencies): Express {
  const app = express();

  app.use(express.json());

  app.get('/api/health', (_req, res) => {
    res.json({ status: 'ok' });
  });

  app.use(notFoundHandler);
  app.use(errorHandler);

  return app;
}
